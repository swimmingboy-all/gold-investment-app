/**
 * alerts.js — 알림 판단 로직 (순수 함수, Node·브라우저 공용)
 *
 * snapshot(cfg, today)          현재 상태 요약 (data/alert_state.json 에 저장되는 형태)
 * diff(prev, cur, cfg, today)   이전 상태 대비 알릴 내용 → { lines, notifiedEvents }
 * compose(cur, lines, cfg)      텔레그램 메시지 텍스트 (HTML parse_mode)
 *
 * 발송·상태 저장은 scripts/notify.js 가 맡는다.
 */

const GoldAlerts = (function () {
    const root = typeof window !== 'undefined' ? window : globalThis;
    const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const sg = (v, d = 0) => (v > 0 ? '+' : '') + (+v).toFixed(d);
    const CRITICAL_SOURCES = { yahoo: 'Yahoo 시세', treasury: '미 재무부 금리', spot: '현물 시세', fred: 'FRED 월간', krx: 'KRX 금 시세' };

    function snapshot(cfg, today) {
        const { GoldStore, GoldScoringEngine, GOLD_RULES, GOLD_LATEST } = root;
        const model = GoldStore.build({});
        const res = GoldScoringEngine.evaluate(model.records, GOLD_RULES.presets[cfg.preset || 'balanced'].weights);
        const m = GoldStore.market({});
        const indicators = {};
        model.records.filter(r => r.rule && r.rule.type !== 'none').forEach(r => {
            indicators[r.id] = { name: r.def.name, score: r.scorable ? r.score : null, status: r.status, value: r.displayValue, unit: r.def.display === 'metric' ? '%' : r.def.unit, decimals: r.def.decimals };
        });
        return {
            date: today,
            generatedAt: (GOLD_LATEST && GOLD_LATEST.generatedAt) || null,
            score: res.finalScore,
            signal: res.signal.type,
            signalLabel: res.signal.korean,
            top: res.bullishDrivers.slice(0, 2).map(r => r.def.name),
            risks: res.bearishRisks.slice(0, 2).map(r => r.def.name),
            gold: m.gold, goldKRW_g: m.goldKRW_g,
            kimchi: m.krx ? Math.round(m.krx.premium * 100) / 100 : null,
            indicators,
            sources: Object.fromEntries(Object.entries(m.sources || {}).map(([k, s]) => [k, !!(s && s.ok)])),
            events: GoldStore.calendarEvents(today)
        };
    }

    function fmtVal(i) {
        if (i.value === null || i.value === undefined) return '';
        const v = Math.abs(i.value) >= 1000 ? Math.round(i.value).toLocaleString('en-US') : (+i.value).toFixed(i.decimals ?? 2);
        return ` (${v}${i.unit ? ' ' + i.unit : ''})`;
    }

    function diff(prev, cur, cfg, today) {
        const lines = [];
        const notified = new Set((prev && prev.notifiedEvents) || []);

        if (prev) {
            // 1) 등급 변경 / 점수 급변
            if (prev.signal !== cur.signal) {
                lines.push(`🔔 <b>등급 변경</b>: ${esc(prev.signalLabel)} → <b>${esc(cur.signalLabel)}</b> (점수 ${sg(prev.score)} → ${sg(cur.score)})`);
            } else if (Math.abs(cur.score - prev.score) >= (cfg.scoreChange || 15)) {
                lines.push(`📈 <b>점수 급변</b>: ${sg(prev.score)} → ${sg(cur.score)} (등급 ${esc(cur.signalLabel)} 유지)`);
            }

            // 2) 지표 구간 이동
            if (cfg.indicatorBandChanges !== false) {
                const moved = Object.entries(cur.indicators).filter(([id, c]) => {
                    const p = prev.indicators && prev.indicators[id];
                    return p && p.score !== null && c.score !== null && p.score !== c.score;
                }).sort((a, b) => Math.abs(b[1].score - (prev.indicators[b[0]].score)) - Math.abs(a[1].score - (prev.indicators[a[0]].score)));
                if (moved.length) {
                    lines.push('🔀 <b>지표 구간 이동</b>');
                    moved.slice(0, 6).forEach(([id, c]) => lines.push(`  • ${esc(c.name)}: ${sg(prev.indicators[id].score)} → ${sg(c.score)}${esc(fmtVal(c))}`));
                    if (moved.length > 6) lines.push(`  • 외 ${moved.length - 6}개`);
                }
            }

            // 3) 수동 입력이 오래되어 점수에서 빠짐
            const newlyStale = Object.entries(cur.indicators).filter(([id, c]) => c.status === 'stale' && prev.indicators && prev.indicators[id] && prev.indicators[id].status !== 'stale');
            if (newlyStale.length) lines.push(`🗓 <b>갱신 필요</b> (오래되어 점수 제외): ${newlyStale.map(([, c]) => esc(c.name)).join(', ')}`);

            // 4) 김치 프리미엄 임계값 통과
            const th = cfg.kimchiPremium ?? 3;
            if (cur.kimchi !== null && prev.kimchi !== null && prev.kimchi !== undefined) {
                if (prev.kimchi < th && cur.kimchi >= th) lines.push(`🇰🇷 <b>김치 프리미엄 ${sg(cur.kimchi, 2)}%</b> — ${th}% 이상으로 올라섰습니다. 국내 매수 시 주의.`);
                if (prev.kimchi >= th && cur.kimchi < th) lines.push(`🇰🇷 김치 프리미엄 ${sg(cur.kimchi, 2)}% — ${th}% 아래로 내려왔습니다.`);
            }

            // 5) 수집 실패로 전환된 원천
            const broke = Object.entries(cur.sources).filter(([k, ok]) => !ok && prev.sources && prev.sources[k] && CRITICAL_SOURCES[k]);
            if (broke.length) lines.push(`⚠️ <b>수집 실패</b>: ${broke.map(([k]) => CRITICAL_SOURCES[k]).join(', ')} — GitHub Actions 로그를 확인하세요.`);
        }

        // 6) 공식 일정 D-day 임박 (한 번만)
        const within = cfg.eventDaysBefore ?? 1;
        const upcoming = (cur.events || []).filter(e => e.exact && e.dDay >= 0 && e.dDay <= within + 1 && !notified.has(`${e.id}:${e.date}`));
        upcoming.forEach(e => {
            const when = e.dDay === 0 ? '오늘(미국 기준)' : e.dDay === 1 ? '내일(미국 기준)' : `${e.dDay}일 후`;
            lines.push(`📅 <b>${esc(e.short)}</b> ${when} · ${e.date}`);
            notified.add(`${e.id}:${e.date}`);
        });

        const keep = [...notified].filter(k => (k.split(':')[1] || '') >= addDaysIso(today, -60));
        return { lines, notifiedEvents: keep };
    }

    function addDaysIso(iso, n) {
        const [y, m, d] = iso.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d + n));
        return dt.toISOString().slice(0, 10);
    }

    function compose(cur, lines, cfg) {
        const head = `<b>Gold Matrix</b> · ${cur.date}\n종합 <b>${sg(cur.score)}</b> ${esc(cur.signalLabel)}` +
            (cur.gold ? ` · 금 $${Math.round(cur.gold).toLocaleString('en-US')}` : '') +
            (cur.goldKRW_g ? ` · ${Math.round(cur.goldKRW_g).toLocaleString('en-US')}원/g` : '') +
            (cur.kimchi !== null ? ` · 김프 ${sg(cur.kimchi, 1)}%` : '');
        const ctx = [cur.top.length ? `우호: ${cur.top.map(esc).join(', ')}` : '', cur.risks.length ? `부담: ${cur.risks.map(esc).join(', ')}` : ''].filter(Boolean).join('\n');
        const link = cfg.dashboardUrl ? `\n\n<a href="${esc(cfg.dashboardUrl)}">대시보드 열기</a>` : '';
        return `${head}\n\n${lines.join('\n')}${ctx ? '\n\n' + ctx : ''}${link}`;
    }

    return { snapshot, diff, compose };
})();

if (typeof window !== 'undefined') window.GoldAlerts = GoldAlerts;
if (typeof module !== 'undefined' && module.exports) module.exports = GoldAlerts;
