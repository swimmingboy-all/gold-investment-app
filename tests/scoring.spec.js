/**
 * scoring.spec.js — 채점 규칙 · 엔진 · 데이터 스토어 검증
 * Node(tests/run.js, CI)와 브라우저(tests/run.html) 양쪽에서 같은 테스트를 실행한다.
 */

const GOLD_TESTS = (function () {
    const root = typeof window !== 'undefined' ? window : globalThis;
    const T = [];
    const test = (name, fn) => T.push({ name, fn });
    const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

    const defs = () => root.GOLD_DEFS;
    const rules = () => root.GOLD_RULES;
    const engine = () => root.GoldScoringEngine;
    const store = () => root.GoldStore;
    const allDefs = () => defs().categories.flatMap(c => c.indicators.map(d => ({ ...d, categoryId: c.id })));

    test('모든 지표에 규칙이 있고, 정의 없는 규칙이 없다', () => {
        const ids = allDefs().map(d => d.id);
        ids.forEach(id => assert(rules().rules[id], `규칙 없음: ${id}`));
        Object.keys(rules().rules).forEach(id => assert(ids.includes(id), `정의 없는 규칙: ${id}`));
        assert(new Set(ids).size === ids.length, '지표 id 중복');
    });

    test('채점 규칙은 오름차순 경계, 단조 점수, −2와 +2를 모두 가진다', () => {
        Object.entries(rules().rules).forEach(([id, r]) => {
            if (r.type === 'none') return;
            assert(['level', 'change'].includes(r.type), `${id}: 알 수 없는 type`);
            assert(r.scores.length === r.cuts.length + 1, `${id}: scores 길이`);
            r.cuts.forEach((c, i) => i && assert(c > r.cuts[i - 1], `${id}: cuts 오름차순 아님`));
            const inc = r.scores.every((s, i) => !i || s >= r.scores[i - 1]);
            const dec = r.scores.every((s, i) => !i || s <= r.scores[i - 1]);
            assert(inc || dec, `${id}: 점수가 단조롭지 않음`);
            assert(r.scores.includes(2) && r.scores.includes(-2), `${id}: −2/+2 양쪽 구간 필요`);
            if (r.type === 'change' && r.basis !== 'prev') assert(r.days > 0, `${id}: days 필요`);
        });
    });

    test('scoreMetric 경계값', () => {
        const r = rules().rules.us10y_tips;
        const s = (v) => engine().scoreMetric(r, v);
        assert(s(1.49) === 2 && s(1.5) === 1 && s(2.0) === 0 && s(2.3) === -1 && s(2.6) === -2 && s(5) === -2, 'TIPS 구간 오류');
        assert(engine().scoreMetric({ type: 'none' }, 1) === null, 'none 규칙은 null');
        assert(engine().scoreMetric(r, null) === null && engine().scoreMetric(r, NaN) === null, '값 없음은 null');
    });

    test('프리셋 가중치 합은 100', () => {
        Object.entries(rules().presets).forEach(([k, p]) => {
            const sum = Object.values(p.weights).reduce((a, b) => a + b, 0);
            assert(sum === 100, `${k}: 합 ${sum}`);
            defs().categories.forEach(c => assert(p.weights[c.id] !== undefined, `${k}: ${c.id} 가중치 없음`));
        });
    });

    const synthetic = (pick) => allDefs().map(d => {
        const r = rules().rules[d.id];
        const scorable = r.type !== 'none';
        return { id: d.id, categoryId: d.categoryId, rule: r, def: d, scorable, score: scorable ? pick(r.scores) : null };
    });

    test('전 지표 최악 → 강한 비우호, 최선 → 강한 우호 (모든 프리셋)', () => {
        Object.entries(rules().presets).forEach(([k, p]) => {
            const worst = engine().evaluate(synthetic(s => Math.min(...s)), p.weights);
            const best = engine().evaluate(synthetic(s => Math.max(...s)), p.weights);
            assert(worst.finalScore === -100 && worst.signal.type === 'STRONG_SELL', `${k}: 최악 ${worst.finalScore}`);
            assert(best.finalScore === 100 && best.signal.type === 'STRONG_BUY', `${k}: 최선 ${best.finalScore}`);
        });
    });

    test('기여도 합 = 종합 점수 (반올림 오차 이내)', () => {
        const recs = synthetic(s => s[1]);
        const res = engine().evaluate(recs, rules().presets.balanced.weights);
        const sum = res.contributions.reduce((a, c) => a + (c.contribution || 0), 0);
        assert(Math.abs(sum - res.finalScore) <= 0.5, `합 ${sum} vs ${res.finalScore}`);
    });

    test('채점 불가 카테고리는 가중치에서 빠지고 재정규화된다', () => {
        const recs = synthetic(() => 2).map(r => (r.categoryId === 'realRate' ? { ...r, scorable: false } : r));
        const res = engine().evaluate(recs, rules().presets.balanced.weights);
        assert(res.categoryScores.realRate.score === null, 'realRate 는 null');
        assert(res.finalScore === 100, `재정규화 실패 ${res.finalScore}`);
    });

    test('수동 입력은 형식이 올바르다', () => {
        Object.entries(root.GOLD_MANUAL || {}).forEach(([id, m]) => {
            assert(allDefs().some(d => d.id === id && d.input.manual), `${id}: 수동 지표 정의 없음`);
            assert(/^\d{4}-\d{2}-\d{2}$/.test(m.asOf), `${id}: asOf 형식`);
            assert(Number.isFinite(m.value), `${id}: value 숫자 아님`);
        });
    });

    test('실제 데이터로 모델이 만들어지고 점수가 범위 안이다', () => {
        if (!root.GOLD_HISTORY) return;
        const model = store().build({ withSpark: true });
        const res = engine().evaluate(model.records, rules().presets.balanced.weights);
        assert(Number.isFinite(res.finalScore) && res.finalScore >= -100 && res.finalScore <= 100, `점수 ${res.finalScore}`);
        assert(res.coverage.scored >= 10, `채점 지표가 너무 적음: ${res.coverage.scored}`);
        ['us10y_tips', 'dxy', 'vix', 'comex_cot', 'gold_silver_ratio'].forEach(id =>
            assert(model.byId[id].value !== null, `${id}: 값 없음`));
    });

    test('시뮬레이터: 실질금리·달러를 악화시키면 점수가 내려간다', () => {
        if (!root.GOLD_HISTORY) return;
        const w = rules().presets.balanced.weights;
        const base = engine().evaluate(store().build().records, w).finalScore;
        const worse = engine().evaluate(store().build({ overrides: { us10y_tips: 3.5, dxy: 115, central_bank_net_buys: 0 } }).records, w).finalScore;
        const better = engine().evaluate(store().build({ overrides: { us10y_tips: 0.5, dxy: 92, central_bank_net_buys: 450 } }).records, w).finalScore;
        assert(worse <= base && better >= base && better > worse, `base ${base}, worse ${worse}, better ${better}`);
    });

    test('과거 시점 모델은 미래 데이터를 쓰지 않는다', () => {
        if (!root.GOLD_HISTORY) return;
        const m = store().build({ asOf: '2023-06-30', autoOnly: true });
        m.records.forEach(r => assert(!r.valueDate || r.valueDate <= '2023-06-30', `${r.id}: ${r.valueDate}`));
        assert(m.records.filter(r => r.manual).every(r => r.value === null), '과거 모델에 수동 값이 섞임');
    });

    test('점수 추이는 범위 안의 값을 낸다', () => {
        if (!root.GOLD_HISTORY) return;
        const pts = store().scoreHistory(rules().presets.balanced.weights, { stepDays: 28, years: 2 });
        assert(pts.length > 20, `점 개수 ${pts.length}`);
        pts.forEach(p => assert(p.score >= -100 && p.score <= 100, `${p.date}: ${p.score}`));
    });

    // ───────── 국내 투자 (js/domestic.js) ─────────
    const dom = () => root.GoldDomestic;
    const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

    test('세후 계산: 비용·세금이 없으면 세후 수익률 = 가격 변화율', () => {
        const r = dom().netResult({ buy: 0, sell: 0, annual: 0, taxRate: 0, allowance: 0 }, 10000000, 10, 1);
        assert(near(r.net, 1000000) && near(r.netPct, 10) && r.tax === 0, JSON.stringify(r));
    });

    test('세후 계산: 15.4% 과세, 해외 ETF 250만 원 공제, 손실이면 세금 0', () => {
        const kr = dom().netResult({ buy: 0, sell: 0, annual: 0, taxRate: 15.4, allowance: 0 }, 10000000, 10, 1);
        assert(near(kr.tax, 154000) && near(kr.net, 846000), `국내 ${kr.tax}`);
        const us = dom().netResult({ buy: 0, sell: 0, annual: 0, taxRate: 22, allowance: 2500000 }, 10000000, 30, 1);
        assert(near(us.tax, 110000), `해외 ${us.tax}`); // (300만 − 250만) × 22%
        const loss = dom().netResult({ buy: 0, sell: 0, annual: 0, taxRate: 15.4, allowance: 0 }, 10000000, -10, 1);
        assert(loss.tax === 0 && near(loss.net, -1000000), `손실 ${loss.net}`);
    });

    test('세후 계산: 매입·매도 비용과 연 보수 반영', () => {
        const r = dom().netResult({ buy: 10, sell: 10, annual: 0, taxRate: 0, allowance: 0 }, 1100, 0, 1);
        assert(near(r.proceeds, 900) && near(r.net, -200), JSON.stringify(r)); // 1100/1.1=1000 → ×0.9 = 900
        const f = dom().netResult({ buy: 0, sell: 0, annual: 1, taxRate: 0, allowance: 0 }, 1000, 0, 2);
        assert(near(f.proceeds, 980.1), `보수 ${f.proceeds}`);
    });

    test('보유 현황: 이동평균 단가와 실현손익, 과다 매도 거부', () => {
        const trades = [
            { date: '2026-01-01', vehicle: 'krx', side: 'buy', grams: 10, price: 100000, fee: 0 },
            { date: '2026-02-01', vehicle: 'krx', side: 'buy', grams: 10, price: 120000, fee: 0 },
            { date: '2026-03-01', vehicle: 'krx', side: 'sell', grams: 5, price: 130000, fee: 1000 },
            { date: '2026-04-01', vehicle: 'krx', side: 'sell', grams: 50, price: 130000, fee: 0 }
        ];
        const { pos, errors } = dom().positions(trades);
        const p = pos.krx;
        assert(near(p.grams, 15) && near(p.avg, 110000), `보유 ${p.grams}g 평단 ${p.avg}`);
        assert(near(p.realized, 5 * 130000 - 1000 - 5 * 110000), `실현 ${p.realized}`);
        assert(errors.length === 1, `오류 ${errors.length}`);
    });

    test('KRX 데이터가 없어도 시세 모델이 만들어진다', () => {
        if (!root.GOLD_HISTORY) return;
        const m = store().market({});
        assert(m.goldKRW_g > 0, '원화 환산가 없음');
        assert(m.krx === null || (m.krx.price > 0 && Number.isFinite(m.krx.premium)), 'krx 형식 오류');
    });

    // ───────── 알림 (js/alerts.js) ─────────
    const A = () => root.GoldAlerts;
    const cfg = { scoreChange: 15, kimchiPremium: 3, eventDaysBefore: 1 };
    const snap = (over = {}) => ({
        date: '2026-12-10', score: -10, signal: 'HOLD', signalLabel: '중립 (Hold)', top: [], risks: [], gold: 3780, goldKRW_g: 160000, kimchi: 1.0,
        indicators: { us10y_tips: { name: 'TIPS', score: -2, status: 'ok', value: 2.81, unit: '%', decimals: 2 }, ism_manufacturing: { name: 'ISM', score: 0, status: 'ok', value: 48.5, unit: 'pt', decimals: 1 } },
        sources: { yahoo: true, treasury: true, spot: true }, events: [], ...over
    });

    test('알림: 첫 실행은 변화 알림 없이 기준만 저장 (공식 일정만 알림)', () => {
        const ev = [{ id: 'fomc', short: 'FOMC', date: '2026-12-11', exact: true, dDay: 1 }, { id: 'cpi', short: 'CPI (추정)', date: '2026-12-11', exact: false, dDay: 1 }];
        const r = A().diff(null, snap({ events: ev }), cfg, '2026-12-10');
        assert(r.lines.length === 1 && r.lines[0].includes('FOMC'), r.lines.join('|'));
        assert(r.notifiedEvents.includes('fomc:2026-12-11'), '일정 기록 안 됨');
    });

    test('알림: 같은 일정은 한 번만 보낸다', () => {
        const ev = [{ id: 'fomc', short: 'FOMC', date: '2026-12-11', exact: true, dDay: 1 }];
        const first = A().diff(snap(), snap({ events: ev }), cfg, '2026-12-10');
        const second = A().diff({ ...snap(), notifiedEvents: first.notifiedEvents }, snap({ events: ev }), cfg, '2026-12-10');
        assert(first.lines.length === 1 && second.lines.length === 0, `${first.lines.length}/${second.lines.length}`);
    });

    test('알림: 등급 변경 · 지표 구간 이동 · 김프 임계값 · 수집 실패', () => {
        const prev = snap();
        const cur = snap({
            score: 25, signal: 'BUY', signalLabel: '우호 (Buy)', kimchi: 3.4,
            indicators: { ...prev.indicators, us10y_tips: { ...prev.indicators.us10y_tips, score: -1, value: 2.5 } },
            sources: { yahoo: false, treasury: true, spot: true }
        });
        const text = A().diff(prev, cur, cfg, '2026-12-10').lines.join('\n');
        ['등급 변경', '지표 구간 이동', 'TIPS: -2 → -1', '김치 프리미엄 +3.40%', '수집 실패'].forEach(s => assert(text.includes(s), `없음: ${s}\n${text}`));
    });

    test('알림: 변화가 없으면 아무것도 보내지 않는다', () => {
        const r = A().diff(snap(), snap({ score: -5 }), cfg, '2026-12-10');
        assert(r.lines.length === 0, r.lines.join('|'));
    });

    test('알림: 실제 데이터로 스냅숏과 메시지를 만든다', () => {
        if (!root.GOLD_HISTORY) return;
        const s = A().snapshot({ preset: 'balanced' }, '2026-12-10');
        assert(Number.isFinite(s.score) && s.indicators.us10y_tips, '스냅숏 오류');
        const msg = A().compose(s, ['테스트'], { dashboardUrl: 'https://example.com/' });
        assert(msg.includes('Gold Matrix') && msg.includes('테스트') && msg.includes('href="https://example.com/"'), msg);
    });

    return T;
})();

function runGoldTests() {
    const results = GOLD_TESTS.map(t => {
        try { t.fn(); return { name: t.name, ok: true }; } catch (e) { return { name: t.name, ok: false, error: e.message }; }
    });
    return { passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { GOLD_TESTS, runGoldTests };
