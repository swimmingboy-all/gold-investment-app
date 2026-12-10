/**
 * app.js — 화면 컨트롤러
 *
 * 모든 숫자·점수·문구는 GoldStore.build() 모델과 GoldScoringEngine.evaluate() 결과에서만 만든다.
 * (화면에 직접 적어 둔 숫자가 없으므로 데이터와 설명이 어긋나지 않는다.)
 */

document.addEventListener('DOMContentLoaded', () => App.init());

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const U = GoldStore.util;
const fmtN = (v, d = 0) => U.fmt(v, d);
const signed = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : U.signed(v, d));
const setText = (id, t) => { const el = $(id); if (el) el.textContent = t; };

const SIMS = [
    { id: 'us10y_tips', label: '10년 TIPS 실질금리', min: 0, max: 3.5, step: 0.05, fmt: (v) => v.toFixed(2) + '%', ends: ['0%', '3.5%'] },
    { id: 'dxy', label: '달러 인덱스 (DXY)', min: 90, max: 115, step: 0.5, fmt: (v) => v.toFixed(1), ends: ['90', '115'] },
    { id: 'central_bank_net_buys', label: '중앙은행 분기 순매입', min: 0, max: 450, step: 10, fmt: (v) => Math.round(v) + '톤', ends: ['0톤', '450톤'] },
    { id: 'usdkrw', label: '원/달러 환율 — 점수 미반영, 원화 금값만', min: 1100, max: 1600, step: 5, fmt: (v) => Math.round(v).toLocaleString() + '원', ends: ['1,100원', '1,600원'] }
];
const PERIODS = [['3m', '3개월'], ['1y', '1년'], ['3y', '3년'], ['5y', '5년']];
const SIGNAL_ORDER = ['STRONG_BUY', 'BUY', 'HOLD', 'SELL', 'STRONG_SELL'];
const STATUS = {
    ok: null,
    stale: { text: '오래됨 · 점수 제외', cls: 'border-amber-500/40 text-amber-300 bg-amber-500/10' },
    insufficient: { text: '비교 데이터 부족 · 점수 제외', cls: 'border-slate-500/40 text-slate-300 bg-slate-500/10' },
    missing: { text: '데이터 없음', cls: 'border-slate-500/40 text-slate-400 bg-slate-500/10' },
    display: { text: '표시 전용', cls: 'border-cyan-500/40 text-cyan-300 bg-cyan-500/10' }
};

const App = {
    tab: 'summary',
    preset: 'balanced',
    overrides: {},
    period: { trend: '5y', category: '1y' },
    model: null,
    result: null,
    market: null,
    trendCache: {},

    init() {
        GoldApiService.restore();
        this.buildControls();
        this.bindEvents();
        this.recompute();
        this.renderAll();
        this.fitTabBar();
        window.addEventListener('resize', () => this.fitTabBar());
        const fromHash = location.hash.slice(1);
        this.switchTab(this.isTab(fromHash) ? fromHash : 'summary', { scroll: false });
        if (window.lucide) lucide.createIcons();
    },

    isTab(t) { return ['summary', 'calendar', 'domestic'].includes(t) || GOLD_DEFS.categories.some(c => c.id === t); },
    isCategory(t) { return GOLD_DEFS.categories.some(c => c.id === t); },
    weights() { return GOLD_RULES.presets[this.preset].weights; },

    recompute() {
        this.model = GoldStore.build({ overrides: this.overrides, withSpark: true });
        this.result = GoldScoringEngine.evaluate(this.model.records, this.weights());
        this.market = GoldStore.market(this.overrides);
    },

    renderAll() {
        const steps = ['renderTicker', 'renderRanges', 'renderScore', 'renderTrend', 'renderDataStatus', 'renderCalendar'];
        steps.forEach(fn => { try { this[fn](); } catch (e) { console.error(fn, e); } });
    },

    // ───────── 컨트롤 생성 & 이벤트 ─────────
    buildControls() {
        $('preset-buttons').innerHTML = Object.entries(GOLD_RULES.presets).map(([k, p]) =>
            `<button class="preset-btn${k === this.preset ? ' active' : ''}" data-preset="${k}">${esc(p.name)}</button>`).join('');
        setText('active-preset-desc', GOLD_RULES.presets[this.preset].description);

        document.querySelectorAll('.period-filter').forEach(box => {
            const scope = box.dataset.scope;
            box.innerHTML = PERIODS.map(([k, l]) => `<button class="period-btn${this.period[scope] === k ? ' active' : ''}" data-period="${k}">${l}</button>`).join('');
        });

        $('sim-sliders').innerHTML = SIMS.map(s => `
            <div class="bg-slate-900/70 p-3 rounded-xl border border-slate-800">
                <div class="flex justify-between mb-1.5 gap-2">
                    <label for="sim-${s.id}" class="text-slate-300 font-medium">${esc(s.label)}</label>
                    <strong class="text-amber-300 font-mono shrink-0" id="sim-${s.id}-val">-</strong>
                </div>
                <input type="range" id="sim-${s.id}" data-sim="${s.id}" min="${s.min}" max="${s.max}" step="${s.step}" class="w-full accent-amber-500 cursor-pointer">
                <div class="flex justify-between text-[10px] text-slate-500 mt-1"><span>${s.ends[0]}</span><span id="sim-${s.id}-base"></span><span>${s.ends[1]}</span></div>
            </div>`).join('');
        this.syncSliders();

        const notes = $('user-investment-notes');
        if (notes) notes.value = localStorage.getItem('gold_app_notes') || '';
    },

    baseValue(id) {
        if (id === 'usdkrw') return GoldStore.market({}).usdkrw;
        const r = GoldStore.build({}).byId[id];
        return r ? r.value : null;
    },

    syncSliders() {
        SIMS.forEach(s => {
            const el = $(`sim-${s.id}`);
            const base = this.baseValue(s.id);
            const v = this.overrides[s.id] !== undefined ? this.overrides[s.id] : base;
            if (v === null || v === undefined) { el.disabled = true; setText(`sim-${s.id}-val`, '데이터 없음'); return; }
            el.value = v;
            setText(`sim-${s.id}-val`, s.fmt(v));
            setText(`sim-${s.id}-base`, `현재 ${s.fmt(base)}`);
        });
    },

    bindEvents() {
        $('sync-live-data-btn').addEventListener('click', () => this.triggerLiveSync());
        $('print-report-btn').addEventListener('click', () => window.print());
        $('reset-sim-btn').addEventListener('click', () => { this.overrides = {}; this.syncSliders(); this.onDataChange(); });

        document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', (e) => this.switchTab(e.currentTarget.dataset.tab)));
        $('preset-buttons').addEventListener('click', (e) => { const b = e.target.closest('.preset-btn'); if (b) this.applyPreset(b.dataset.preset); });
        document.querySelectorAll('.period-filter').forEach(box => box.addEventListener('click', (e) => {
            const b = e.target.closest('.period-btn'); if (!b) return;
            const scope = box.dataset.scope;
            this.period[scope] = b.dataset.period;
            box.querySelectorAll('.period-btn').forEach(x => x.classList.toggle('active', x === b));
            if (scope === 'trend') this.renderTrend(); else this.renderCategory(this.tab);
        }));
        $('sim-sliders').addEventListener('input', (e) => {
            const id = e.target.dataset.sim; if (!id) return;
            const v = parseFloat(e.target.value);
            this.overrides[id] = v;
            setText(`sim-${id}-val`, SIMS.find(s => s.id === id).fmt(v));
            this.onDataChange();
        });
        $('user-investment-notes').addEventListener('input', (e) => localStorage.setItem('gold_app_notes', e.target.value));
        $('summary-matrix-grid').addEventListener('click', (e) => { const c = e.target.closest('[data-goto]'); if (c) this.switchTab(c.dataset.goto); });
    },

    /** 시뮬레이터·실시간 시세 변경 시: 다시 계산하고 영향받는 부분만 다시 그림 */
    onDataChange() {
        this.recompute();
        this.renderTicker();
        this.renderRanges();
        this.renderScore();
    },

    fitTabBar() {
        const h = $('app-header'), nav = $('tab-nav');
        if (h && nav) nav.style.top = h.offsetHeight + 'px';
    },

    // ───────── 헤더 ─────────
    renderTicker() {
        const m = this.market;
        setText('ticker-gold-usd', m.gold ? `$${fmtN(m.gold, 2)}` : '-');
        setText('ticker-gold-krw-g', m.goldKRW_g ? `${fmtN(m.goldKRW_g)}원` : '-');
        setText('ticker-gold-krw-don', m.goldKRW_don ? `${fmtN(m.goldKRW_don)}원` : '-');
        setText('ticker-usdkrw', m.usdkrw ? `${fmtN(m.usdkrw, 1)}원` : '-');
        setText('ticker-dxy', m.dxy ? fmtN(m.dxy, 2) : '-');
        setText('ticker-us10y', m.us10y !== null ? `${fmtN(m.us10y, 2)}%` : '-');
        setText('ticker-tips', m.us10yTips !== null ? `${fmtN(m.us10yTips, 2)}%` : '-');
        if (m.krx) {
            $('ticker-krx-chip').classList.remove('hidden');
            setText('ticker-krx', `${fmtN(m.krx.price)}원`);
            const k = $('ticker-kimchi');
            k.textContent = `(프리미엄 ${signed(m.krx.premium, 1)}%)`;
            k.className = `text-[10px] ${m.krx.premium >= 3 ? 'text-rose-300' : 'text-slate-400'}`;
        }

        let label = m.updatedAtKst ? m.updatedAtKst.replace(' KST', '') : '없음';
        if (m.priceSource === 'live' && m.priceAt) {
            const t = new Date(m.priceAt);
            label = `실시간 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
        }
        setText('header-last-updated', label);
        const ageH = m.generatedAt ? (Date.now() - Date.parse(m.generatedAt)) / 3600000 : Infinity;
        const dot = $('freshness-dot');
        dot.className = `relative inline-flex rounded-full h-2 w-2 ${ageH < 96 ? 'bg-emerald-500' : 'bg-amber-500'}`;
        dot.parentElement.title = ageH < 96 ? '봇 데이터가 최신입니다' : `봇 데이터가 ${Math.round(ageH / 24)}일 전 것입니다 — GitHub Actions 상태를 확인하세요`;
    },

    // ───────── 레인지 & 추세 ─────────
    renderRanges() {
        const m = this.market;
        setText('range-current-gold', m.gold ? `$${fmtN(m.gold, 1)}/oz` : '-');
        const labels = { '3m': '최근 3개월', '6m': '최근 6개월', '1y': '최근 1년' };
        $('gold-price-ranges-grid').innerHTML = ['3m', '6m', '1y'].map(k => {
            const r = m.ranges[k];
            if (!r) return `<div class="bg-slate-900/90 p-3.5 rounded-xl border border-slate-800 text-xs text-slate-500">${labels[k]}: 데이터 없음</div>`;
            const where = r.pos <= 25 ? '범위 하단 25%' : r.pos >= 75 ? '범위 상단 25%' : '범위 중간';
            return `
                <div class="bg-slate-900/90 p-3.5 rounded-xl border border-slate-800">
                    <div class="text-xs font-bold text-white mb-2 pb-1.5 border-b border-slate-800">${labels[k]}</div>
                    <div class="grid grid-cols-2 gap-2 text-xs mb-3">
                        <div class="bg-slate-800/50 p-2 rounded-lg">
                            <span class="text-[10px] text-slate-400 block">최저가</span>
                            <strong class="text-slate-100 font-mono">$${fmtN(r.low, 1)}</strong>
                            <span class="text-[10px] text-slate-300 block mt-0.5">저점 대비 ${signed(r.vsLow, 1)}%</span>
                        </div>
                        <div class="bg-slate-800/50 p-2 rounded-lg">
                            <span class="text-[10px] text-slate-400 block">최고가</span>
                            <strong class="text-slate-100 font-mono">$${fmtN(r.high, 1)}</strong>
                            <span class="text-[10px] text-slate-300 block mt-0.5">고점 대비 ${signed(r.vsHigh, 1)}%</span>
                        </div>
                    </div>
                    <div class="flex justify-between text-[11px] mb-1"><span class="text-slate-400">범위 내 위치</span><strong class="text-amber-300 font-mono">${fmtN(r.pos, 0)}% <span class="text-slate-400 font-sans font-medium">(${where})</span></strong></div>
                    <div class="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden"><div class="bg-amber-400 h-full rounded-full" style="width:${r.pos}%"></div></div>
                </div>`;
        }).join('');

        const t = m.trend;
        setText('trend-context', t
            ? `가격 추세 (점수 미반영 참고값) · COMEX 선물 종가 $${fmtN(t.last, 1)} (${t.date}) · 200일 이동평균 대비 ${signed(t.vsMa200, 1)}% · 1개월 ${signed(t.ret1m, 1)}% · 3개월 ${signed(t.ret3m, 1)}% · 1년 ${signed(t.ret1y, 1)}%`
            : '');
    },

    // ───────── 종합 판정 ─────────
    recValueText(r) {
        const v = r.displayValue;
        if (v === null || v === undefined) return '-';
        const d = r.def;
        const unit = d.display === 'metric' ? '%' : d.unit;
        return (d.display === 'metric' ? signed(v, d.decimals) : fmtN(v, d.decimals)) + (unit ? ` ${unit}` : '');
    },

    renderScore() {
        const res = this.result;
        const s = res.finalScore, sig = res.signal;

        const scoreEl = $('final-score-display');
        scoreEl.textContent = (s > 0 ? '+' : '') + s;
        scoreEl.style.color = sig.color;
        $('gauge-needle').style.transform = `rotate(${Math.max(-100, Math.min(100, s)) * 0.9}deg)`;
        const badge = $('signal-badge');
        badge.className = `inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold border ${sig.badgeClass}`;
        badge.textContent = `${sig.arrow} ${sig.korean}`;

        const top = res.bullishDrivers[0], risk = res.bearishRisks[0];
        let summary = sig.summary;
        if (top) summary += ` 가장 강한 우호 요인은 ${top.def.name}(${signed(top.score, 0)}),`;
        if (risk) summary += ` 가장 강한 부담 요인은 ${risk.def.name}(${signed(risk.score, 0)})입니다.`;
        else if (top) summary = summary.replace(/,$/, '입니다.');
        setText('signal-summary', summary);
        setText('signal-recommendation', sig.recommendation);
        const sim = Object.keys(this.overrides).length ? ' · 시뮬레이션 적용 중' : '';
        setText('coverage-text', `${res.coverage.scored}/${res.coverage.total}개 지표 채점${sim}`);
        setText('target-allocation-text', sig.allocation);

        const item = (r, positive) => `
            <li class="flex items-start gap-2 text-xs text-slate-300">
                <span class="inline-flex items-center justify-center min-w-[22px] h-4 px-1 rounded ${positive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'} shrink-0 mt-0.5 font-bold text-[10px]">${signed(r.score, 0)}</span>
                <div><strong class="text-white">${esc(r.def.name)}</strong> <span class="text-slate-400">${this.recValueText(r)}</span>
                <p class="text-slate-400 mt-0.5">${esc(r.metricLabel ? r.metricLabel + ' ' : '')}기준 구간 ${esc(r.band)}</p></div>
            </li>`;
        $('bullish-drivers-list').innerHTML = res.bullishDrivers.map(r => item(r, true)).join('') || '<li class="text-xs text-slate-500">해당 지표 없음</li>';
        $('bearish-risks-list').innerHTML = res.bearishRisks.map(r => item(r, false)).join('') || '<li class="text-xs text-slate-500">해당 지표 없음</li>';

        setText('domestic-strategy-text', this.domesticText());

        const cats = GOLD_DEFS.categories;
        GoldCharts.radar('radar-chart-canvas', cats.map(c => c.short), cats.map(c => res.categoryScores[c.id].score));
        this.renderBreakdown();
        this.renderMatrix();
    },

    domesticText() {
        const m = this.market, k = m.krw;
        if (!k || !m.usdkrw) return '환율 데이터가 없어 원화 관점 분석을 생략합니다.';
        const parts = [];
        parts.push(`원/달러 ${fmtN(m.usdkrw, 1)}원은 최근 1년 범위(${fmtN(k.lo1y)}~${fmtN(k.hi1y)}원) 중 아래에서 ${fmtN(k.pctile1y)}% 위치입니다.`);
        if (k.pctile1y >= 80) parts.push('환율이 1년 고점권이라, 지금 사는 금에는 이후 환율이 내릴 때 원화 손실이 함께 붙습니다. 매수를 나누어 환율 위험도 분산하세요.');
        else if (k.pctile1y <= 20) parts.push('환율이 1년 저점권이라 원화로 금을 사기에 환율 측면은 유리한 편입니다.');
        else parts.push('환율은 1년 범위의 중간이라 환율 측면의 유불리는 크지 않습니다.');
        if (k.decomp3m) parts.push(`최근 3개월 원화 금값 ${signed(k.decomp3m.krw, 1)}% = 국제 금 ${signed(k.decomp3m.usd, 1)}% × 환율 ${signed(k.decomp3m.fx, 1)}% 효과.`);
        return parts.join(' ');
    },

    renderBreakdown() {
        const res = this.result, w = this.weights();
        const contrib = Object.fromEntries(res.contributions.map(c => [c.id, c.contribution]));
        const rows = GOLD_DEFS.categories.map(cat => {
            const cs = res.categoryScores[cat.id];
            const catModel = this.model.categories.find(c => c.id === cat.id);
            const sum = catModel.indicators.reduce((a, r) => a + (contrib[r.id] || 0), 0);
            const head = `<tr class="bg-slate-800/60 text-slate-100">
                <td class="px-2 py-1.5 font-bold">${esc(cat.name)}</td>
                <td class="px-2 py-1.5 text-right font-mono">${w[cat.id] || 0}%</td>
                <td class="px-2 py-1.5 text-right font-mono">${cs.score === null ? '-' : signed(cs.score, 0)}</td>
                <td class="px-2 py-1.5 text-right text-slate-400">${cs.scored}/${cs.total}</td>
                <td class="px-2 py-1.5"></td>
                <td class="px-2 py-1.5 text-right font-mono font-bold">${w[cat.id] ? signed(sum, 1) : '<span class="text-slate-500 font-normal">미반영</span>'}</td></tr>`;
            const body = catModel.indicators.map(r => {
                const st = STATUS[r.status];
                const flag = [st ? `<span class="status-pill ${st.cls}">${st.text}</span>` : '',
                    r.overridden ? '<span class="status-pill border-violet-500/40 text-violet-300 bg-violet-500/10">시뮬레이션</span>' : '',
                    r.manual && !r.verified ? '<span class="status-pill border-amber-500/40 text-amber-300 bg-amber-500/10">수동·미확인</span>' : ''].join(' ');
                return `<tr class="border-t border-slate-800/70 text-slate-300">
                    <td class="px-2 py-1 pl-5">${esc(r.def.name)}</td>
                    <td class="px-2 py-1 text-right font-mono whitespace-nowrap">${this.recValueText(r)}</td>
                    <td class="px-2 py-1 text-right font-mono">${r.score === null ? '-' : signed(r.score, 0)}</td>
                    <td class="px-2 py-1 text-[11px] text-slate-400 whitespace-nowrap">${esc(r.metricLabel ? r.metricLabel + ' ' + signed(r.metric, 2) : '')}</td>
                    <td class="px-2 py-1 text-[11px]">${r.band ? `<span class="text-slate-400">${esc(r.band)}</span>` : ''} ${flag}</td>
                    <td class="px-2 py-1 text-right font-mono">${contrib[r.id] === null || contrib[r.id] === undefined ? '-' : signed(contrib[r.id], 1)}</td></tr>`;
            }).join('');
            return head + body;
        }).join('');
        $('score-breakdown').innerHTML = `
            <table class="w-full text-xs min-w-[720px]">
                <thead class="text-[11px] text-slate-400"><tr>
                    <th class="text-left px-2 py-1 font-medium">카테고리 / 지표</th><th class="text-right px-2 py-1 font-medium">가중치 / 값</th>
                    <th class="text-right px-2 py-1 font-medium">점수</th><th class="text-left px-2 py-1 font-medium">채점 기준값</th>
                    <th class="text-left px-2 py-1 font-medium">구간 · 상태</th><th class="text-right px-2 py-1 font-medium">기여도</th></tr></thead>
                <tbody>${rows}</tbody>
                <tfoot><tr class="border-t-2 border-slate-600 text-slate-100"><td class="px-2 py-1.5 font-bold" colspan="5">종합 점수</td><td class="px-2 py-1.5 text-right font-mono font-bold">${signed(this.result.finalScore, 0)}</td></tr></tfoot>
            </table>`;
    },

    renderMatrix() {
        const res = this.result, w = this.weights();
        const cards = GOLD_DEFS.categories.map(cat => {
            const cs = res.categoryScores[cat.id];
            const catModel = this.model.categories.find(c => c.id === cat.id);
            const head = catModel.indicators.find(r => r.id === cat.headline);
            const strongest = catModel.indicators.filter(r => r.scorable).sort((a, b) => Math.abs(b.score) - Math.abs(a.score))[0];
            const score = cs.score;
            const badgeCls = score === null ? 'bg-slate-700/60 text-slate-400 border-slate-600'
                : score > 15 ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    : score < -15 ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-slate-700/60 text-slate-300 border-slate-600';
            const desc = cs.scored
                ? `채점 ${cs.scored}/${cs.total}개${strongest ? ` · 가장 강한 신호: ${strongest.def.name} (${signed(strongest.score, 0)})` : ''}`
                : '채점 가능한 지표가 없습니다 (데이터 대기 또는 오래됨).';
            return `
                <div class="glass-card p-4 rounded-xl cursor-pointer flex flex-col justify-between" data-goto="${cat.id}" role="button" tabindex="0">
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <span class="text-xs font-bold text-amber-400">${esc(cat.name)}</span>
                            <span class="text-[10px] px-2 py-0.5 rounded-full border ${badgeCls} font-bold">${score === null ? '데이터 없음' : signed(score, 0) + '점'}</span>
                        </div>
                        <div class="text-base font-black text-white mb-1.5">${head ? `${esc(head.def.name.replace(/\s*\(.*\)$/, ''))} ${this.recValueText(head)}` : '-'}</div>
                        <p class="text-[11px] text-slate-400 leading-relaxed">${esc(desc)}</p>
                    </div>
                    <div class="mt-3 pt-2 border-t border-slate-800/60 text-[10px] text-slate-500 flex items-center justify-between">
                        <span>가중치 ${w[cat.id] || 0}%</span><span>상세 보기 ›</span>
                    </div>
                </div>`;
        });
        const nextEvt = this.calendarEvents().find(e => e.dDay >= 0);
        cards.push(`
            <div class="glass-card p-4 rounded-xl cursor-pointer flex flex-col justify-between" data-goto="calendar" role="button" tabindex="0">
                <div>
                    <div class="flex items-center justify-between mb-2"><span class="text-xs font-bold text-cyan-400">8. 캘린더</span>
                    <span class="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold">${nextEvt ? (nextEvt.dDay === 0 ? 'D-DAY' : 'D-' + nextEvt.dDay) : '-'}</span></div>
                    <div class="text-base font-black text-white mb-1.5">${nextEvt ? esc(nextEvt.short) : '예정 일정 없음'}</div>
                    <p class="text-[11px] text-slate-400">${nextEvt ? esc(nextEvt.date) : ''}</p>
                </div>
                <div class="mt-3 pt-2 border-t border-slate-800/60 text-[10px] text-slate-500 text-right">일정 보기 ›</div>
            </div>`);
        $('summary-matrix-grid').innerHTML = cards.join('');
    },

    // ───────── 점수 추이 ─────────
    renderTrend() {
        if (!this.trendCache[this.preset]) this.trendCache[this.preset] = GoldStore.scoreHistory(this.weights());
        const pts = this.trendCache[this.preset];
        GoldCharts.scoreTrend('score-trend-canvas', 'score-trend-gold-canvas', pts, this.period.trend);

        const out = GoldStore.gradeOutcomes(pts);
        const labels = Object.fromEntries(GOLD_RULES.signalBands.map(b => [b.type, b.label]));
        const rows = SIGNAL_ORDER.map(t => {
            const o = out[t];
            if (!o) return `<tr class="border-t border-slate-800 text-slate-500"><td class="px-2 py-1">${labels[t]}</td><td class="px-2 py-1 text-right" colspan="4">해당 주 없음</td></tr>`;
            return `<tr class="border-t border-slate-800 text-slate-300"><td class="px-2 py-1">${labels[t]}</td>
                <td class="px-2 py-1 text-right font-mono">${o.weeks}</td>
                <td class="px-2 py-1 text-right font-mono">${o.avg1m === null ? '-' : signed(o.avg1m, 1) + '%'}</td>
                <td class="px-2 py-1 text-right font-mono">${o.avg3m === null ? '-' : signed(o.avg3m, 1) + '%'}</td>
                <td class="px-2 py-1 text-right font-mono">${o.hit3m === null ? '-' : fmtN(o.hit3m) + '% (' + o.n3m + '주)'}</td></tr>`;
        }).join('');
        $('grade-outcomes').innerHTML = `<table class="w-full text-xs min-w-[520px]"><thead class="text-[11px] text-slate-400"><tr>
            <th class="text-left px-2 py-1 font-medium">등급</th><th class="text-right px-2 py-1 font-medium">주 수</th>
            <th class="text-right px-2 py-1 font-medium">이후 1개월 평균</th><th class="text-right px-2 py-1 font-medium">이후 3개월 평균</th>
            <th class="text-right px-2 py-1 font-medium">3개월 후 상승 비율</th></tr></thead><tbody>${rows}</tbody></table>`;
    },

    // ───────── 카테고리 상세 ─────────
    renderCategory(catId) {
        const cat = GOLD_DEFS.categories.find(c => c.id === catId);
        if (!cat) return;
        const res = this.result, w = this.weights();
        const catModel = this.model.categories.find(c => c.id === catId);
        const cs = res.categoryScores[catId];
        const panels = GoldCharts.panelsFor(catId, this.period.category);

        $('category-views-container').innerHTML = `
            <div class="p-6 rounded-2xl glass-card">
                <div class="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-slate-700/60 mb-6 gap-3">
                    <div>
                        <div class="flex items-center gap-2 flex-wrap">
                            <h3 class="text-xl font-bold text-white">${esc(cat.name)}</h3>
                            <span class="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30 font-semibold">가중치 ${w[catId] || 0}% · 점수 ${cs.score === null ? '-' : signed(cs.score, 0)}</span>
                        </div>
                        <p class="text-xs text-slate-400 mt-1">${esc(cat.description)}</p>
                    </div>
                    <div class="bg-slate-800/80 px-4 py-2 rounded-xl border border-slate-700 text-xs max-w-xl text-amber-200/90">${esc(cat.coreLogic)}</div>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">${catModel.indicators.map(r => this.indicatorCard(r)).join('')}</div>
                <div class="space-y-3">
                    ${panels.map(p => `
                        <div class="bg-slate-900/60 p-4 rounded-xl border border-slate-800">
                            <h4 class="text-xs font-semibold text-slate-200 mb-2">${esc(p.title)}</h4>
                            ${p.empty ? '<p class="text-xs text-slate-500 py-8 text-center">아직 데이터가 없습니다. (FRED 월간 지표는 GitHub Actions에서 수집됩니다)</p>'
                                : `<div class="h-56 relative"><canvas id="${p.id}" aria-label="${esc(p.title)}"></canvas></div>
                                   <details class="mt-2 text-[11px] text-slate-400"><summary>표로 보기 (최근 12개)</summary><div class="mt-2 overflow-x-auto">${GoldCharts.tableHtml(p)}</div></details>`}
                        </div>`).join('')}
                </div>
            </div>`;
        // 카테고리 DOM 을 새로 그렸으므로 이전 캔버스에 묶인 차트 인스턴스는 모두 정리
        Object.keys(GoldCharts.instances).forEach(k => { if (k.startsWith('chart-')) { GoldCharts.instances[k].destroy(); delete GoldCharts.instances[k]; } });
        GoldCharts.renderPanels(panels);
        if (window.lucide) lucide.createIcons();
    },

    indicatorCard(r) {
        const d = r.def;
        const st = STATUS[r.status];
        const scoreCls = r.score === null ? 'bg-slate-700/50 text-slate-300 border-slate-600'
            : r.score > 0 ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : r.score < 0 ? 'bg-rose-500/10 text-rose-300 border-rose-500/30' : 'bg-slate-700/50 text-slate-300 border-slate-600';
        const scoreText = r.score === null ? (st ? st.text : '-') : `${GOLD_RULES.scoreWords[String(r.score)]} (${signed(r.score, 0)})`;
        const src = r.manual
            ? '<span class="status-pill border-amber-500/40 text-amber-300 bg-amber-500/10">수동 입력</span>'
            : '<span class="status-pill border-cyan-500/40 text-cyan-300 bg-cyan-500/10">자동 수집</span>';
        const unverified = r.manual && !r.verified ? '<span class="status-pill border-amber-500/40 text-amber-200 bg-amber-500/10" title="data/manual_inputs.js 에서 원문 대조 후 verified: true 로 바꾸세요">미확인 값</span>' : '';
        const change = (r.change !== null && d.display !== 'metric' && !r.overridden)
            ? `<span class="text-xs text-slate-300 font-mono ml-auto">직전 대비 ${signed(r.change, d.decimals)}</span>` : '';
        const when = r.period || r.valueDate || '-';
        const age = r.ageDays !== null ? ` · ${r.ageDays}일 전` : '';
        const rule = r.rule && r.rule.type !== 'none'
            ? `<div><span class="text-slate-500">채점:</span> <span class="text-slate-300">${esc(r.metricLabel ? `${r.metricLabel} ${signed(r.metric, 2)} → ` : '')}${r.band ? `구간 ${esc(r.band)}` : '계산 불가'}</span></div>`
            : '<div class="text-slate-500">점수에 넣지 않는 참고 지표입니다.</div>';
        return `
            <div class="bg-slate-800/40 border border-slate-700/50 rounded-xl p-4 flex flex-col justify-between">
                <div>
                    <div class="flex items-start justify-between gap-2 mb-1">
                        <div class="flex items-center gap-1.5 flex-wrap">${src}${unverified}${r.status === 'stale' ? `<span class="status-pill ${STATUS.stale.cls}">${STATUS.stale.text}</span>` : ''}</div>
                        <span class="text-[11px] px-2 py-0.5 rounded-full border ${scoreCls} font-semibold shrink-0">${esc(scoreText)}</span>
                    </div>
                    <h5 class="text-sm font-bold text-white">${esc(d.name)}</h5>
                    <div class="flex items-baseline gap-2 my-2">
                        <span class="text-2xl font-black text-amber-400">${this.recValueText(r)}</span>
                        ${change}
                    </div>
                    ${r.spark ? `<div class="mb-2" title="최근 추이">${GoldCharts.sparkline(r.spark)}</div>` : ''}
                    <p class="text-xs text-slate-300 leading-relaxed mb-3">${esc(d.about)}</p>
                </div>
                <div class="pt-2 border-t border-slate-700/40 text-[11px] text-slate-400 flex flex-col gap-1">
                    ${rule}
                    <div><span class="text-slate-500">관계:</span> ${esc(d.goldCorrelation)}</div>
                    <div class="flex items-center justify-between mt-1 pt-1 border-t border-slate-700/30 gap-2">
                        <span class="text-slate-500">기준: <span class="text-slate-300">${esc(when)}${age}</span></span>
                        <a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="text-cyan-400 hover:underline shrink-0">출처 ↗</a>
                    </div>
                    <div class="text-[10px] text-slate-500">${esc(d.code)}</div>
                </div>
            </div>`;
    },

    // ───────── 캘린더 ─────────
    calendarEvents() {
        const today = U.todayIso();
        const firstFriday = (y, m) => { for (let d = 1; d <= 7; d++) { const dt = new Date(y, m, d); if (dt.getDay() === 5) return U.toIso(dt); } return null; };
        const midWeekday = (y, m, day) => { const dt = new Date(y, m, day); while (dt.getDay() === 0 || dt.getDay() === 6) dt.setDate(dt.getDate() + 1); return U.toIso(dt); };
        const next = (fn) => { const t = new Date(); for (let k = 0; k < 3; k++) { const d = fn(t.getFullYear(), t.getMonth() + k); if (d && d >= today) return d; } return null; };

        const fomc = GOLD_DEFS.fomcDecisionDates.find(d => d >= today);
        const wgc = GOLD_DEFS.wgcReportDates.find(d => d >= today);
        const cpi = next((y, m) => midWeekday(y, m, 12));
        const events = [
            fomc && { short: 'FOMC 금리 결정', name: '미국 FOMC 금리 결정 & 기자회견', date: fomc, impact: 5, exact: true, note: '연준 공식 일정' },
            { short: '고용보고서 (추정)', name: '미국 고용보고서 (비농업 고용 · 실업률)', date: next(firstFriday), impact: 4, exact: false, note: '통상 매월 첫째 금요일 — 날짜는 추정' },
            cpi && { short: 'CPI (추정)', name: '미국 소비자물가 (CPI)', date: cpi, impact: 4, exact: false, note: '통상 매월 중순 — 날짜는 추정' },
            wgc && { short: 'WGC 수요 보고서', name: 'WGC 금 수요 동향 분기 보고서', date: wgc, impact: 4, exact: false, note: '대략적 시기 — WGC 사이트 확인' }
        ].filter(e => e && e.date);
        return events.map(e => ({ ...e, dDay: U.daysBetween(today, e.date) })).sort((a, b) => a.dDay - b.dDay);
    },

    renderCalendar() {
        $('economic-calendar-list').innerHTML = this.calendarEvents().map(e => {
            const badge = e.dDay === 0 ? 'D-DAY' : `D-${e.dDay}`;
            const box = e.dDay <= 1 ? 'bg-rose-500/20 border-rose-500/50 text-rose-200' : 'bg-amber-500/10 border-amber-500/20 text-amber-300';
            return `
                <div class="flex items-center justify-between p-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60 gap-3">
                    <div class="flex items-center gap-3">
                        <div class="w-14 h-12 rounded-xl ${box} border flex items-center justify-center font-black text-sm shrink-0">${badge}</div>
                        <div>
                            <h5 class="text-sm font-bold text-white">${esc(e.name)}</h5>
                            <p class="text-xs text-slate-400 mt-0.5"><span class="text-amber-300/80 font-mono">${e.date}</span> · ${esc(e.note)}</p>
                        </div>
                    </div>
                    <span class="text-[11px] text-amber-300 shrink-0" aria-label="중요도 ${e.impact}/5">${'★'.repeat(e.impact)}<span class="text-slate-600">${'★'.repeat(5 - e.impact)}</span></span>
                </div>`;
        }).join('');
        setText('calendar-note', 'FOMC는 연준 공식 일정(2027년은 2026-11-12 개정 발표 반영)입니다. 고용·CPI는 통상 패턴으로 추정한 날짜이니 BLS 일정을 함께 확인하세요.');

        const w = GOLD_RULES.presets.balanced.weights;
        $('priority-tips-list').innerHTML = GOLD_DEFS.categories.slice().sort((a, b) => (w[b.id] || 0) - (w[a.id] || 0)).map((c, i) => `
            <div class="p-3 rounded-xl bg-slate-800/40 border border-slate-700/60 flex items-start gap-3">
                <div class="w-7 h-7 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs shrink-0 border border-amber-500/30">${i + 1}</div>
                <div><div class="flex items-center gap-2"><strong class="text-sm text-white">${esc(c.name)}</strong><span class="text-xs text-amber-400 font-semibold">${w[c.id] ? `가중치 ${w[c.id]}%` : '참고 (점수 미반영)'}</span></div>
                <p class="text-xs text-slate-300 mt-1">${esc(c.description)}</p></div>
            </div>`).join('');

        $('data-sources-list').innerHTML = GOLD_DEFS.dataSources.map(s => `
            <div class="p-3 rounded-xl bg-slate-800/30 border border-slate-700/40 text-xs">
                <div class="flex items-center justify-between mb-1"><strong class="text-amber-400">${esc(s.name)}</strong>
                <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" class="text-cyan-400 hover:underline text-[11px]">바로가기 ↗</a></div>
                <p class="text-slate-400">${esc(s.target)}</p>
            </div>`).join('');
    },

    // ───────── 데이터 상태 ─────────
    renderDataStatus() {
        const src = this.market.sources || {};
        const names = { yahoo: 'Yahoo Finance 시세', treasury: '미 재무부 금리', cftc: 'CFTC 선물 포지션', spot: '현물 금·은·환율', etf: '금 ETF 보유량', fred: 'FRED 월간 거시', krx: 'KRX 금현물 (공공데이터)' };
        const cards = Object.entries(names).map(([k, label]) => {
            const s = src[k];
            const ok = s && s.ok;
            return `<div class="p-2.5 rounded-lg border ${ok ? 'border-slate-700/60 bg-slate-800/30' : 'border-amber-500/30 bg-amber-500/5'}">
                <div class="flex items-center justify-between"><strong class="text-slate-200">${label}</strong><span class="${ok ? 'text-emerald-400' : 'text-amber-300'}">${ok ? '✓ 정상' : '⚠ 확인 필요'}</span></div>
                <div class="text-[11px] text-slate-400 mt-0.5">${s ? `기준 ${esc((s.asOf || '-').slice(0, 16).replace('T', ' '))} · ${esc(s.note || '')}` : '기록 없음'}</div></div>`;
        });
        const manual = this.model.records.filter(r => r.manual);
        const unverified = manual.filter(r => !r.verified).length;
        const stale = this.model.records.filter(r => r.status === 'stale').map(r => r.def.name);
        cards.push(`<div class="p-2.5 rounded-lg border ${unverified || stale.length ? 'border-amber-500/30 bg-amber-500/5' : 'border-slate-700/60 bg-slate-800/30'} md:col-span-3">
            <strong class="text-slate-200">수동 입력 지표 (data/manual_inputs.js)</strong>
            <div class="text-[11px] text-slate-400 mt-0.5">${manual.length}개 중 원문 미확인 ${unverified}개${stale.length ? ` · 오래되어 점수 제외: ${esc(stale.join(', '))}` : ''}</div></div>`);
        $('data-status-grid').innerHTML = cards.join('');
        setText('data-status-summary', this.market.updatedAtKst ? `마지막 봇 수집 ${this.market.updatedAtKst}` : '봇 수집 기록 없음');
    },

    // ───────── 탭 ─────────
    switchTab(tabId, { scroll = true } = {}) {
        this.tab = tabId;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
        $('view-summary').classList.toggle('hidden', tabId !== 'summary');
        $('view-calendar').classList.toggle('hidden', tabId !== 'calendar');
        $('view-domestic').classList.toggle('hidden', tabId !== 'domestic');
        $('view-categories').classList.toggle('hidden', !this.isCategory(tabId));
        if (this.isCategory(tabId)) this.renderCategory(tabId);
        if (tabId === 'domestic') { try { GoldDomestic.render(GoldStore.market({})); } catch (e) { console.error('domestic', e); } }
        if (history.replaceState) history.replaceState(null, '', tabId === 'summary' ? location.pathname + location.search : '#' + tabId);
        if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    applyPreset(key) {
        if (!GOLD_RULES.presets[key]) return;
        this.preset = key;
        document.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === key));
        setText('active-preset-desc', GOLD_RULES.presets[key].description);
        this.result = GoldScoringEngine.evaluate(this.model.records, this.weights());
        this.renderScore();
        this.renderTrend();
    },

    // ───────── 실시간 동기화 ─────────
    async triggerLiveSync() {
        const btn = $('sync-live-data-btn');
        btn.disabled = true; btn.classList.add('opacity-75');
        btn.querySelectorAll('svg, i').forEach(el => el.classList.add('animate-spin'));
        setText('sync-btn-text', '조회 중...');
        try {
            const res = await GoldApiService.syncAllLiveData();
            this.onDataChange();
            ['ticker-gold-usd', 'ticker-gold-krw-g', 'ticker-usdkrw'].forEach(id => {
                const el = $(id); el.classList.remove('flash-highlight'); void el.offsetWidth; el.classList.add('flash-highlight');
            });
            if (res.updatedItems.length) this.showToast('현재 시세 반영', res.updatedItems.map(esc).join('<br>') + (res.errors.length ? `<br><span class="text-amber-300">실패: ${esc(res.errors.join(', '))}</span>` : ''), true);
            else this.showToast('시세 조회 실패', '모든 시세 API 응답이 없어 기존 데이터를 유지합니다.', false);
        } catch (e) {
            this.showToast('동기화 오류', esc(e.message || e), false);
        } finally {
            btn.disabled = false; btn.classList.remove('opacity-75');
            btn.querySelectorAll('.animate-spin').forEach(el => el.classList.remove('animate-spin'));
            setText('sync-btn-text', '현재 시세 동기화');
        }
    },

    showToast(title, html, ok = true) {
        let box = $('toast-container');
        if (!box) { box = document.createElement('div'); box.id = 'toast-container'; document.body.appendChild(box); }
        const t = document.createElement('div');
        t.className = 'toast-message';
        t.setAttribute('role', 'status');
        t.innerHTML = `<span class="${ok ? 'text-emerald-400' : 'text-rose-400'} font-bold">${ok ? '✓' : '!'}</span><div><strong class="block text-white mb-0.5">${esc(title)}</strong><div class="text-xs text-slate-300 leading-relaxed">${html}</div></div>`;
        box.appendChild(t);
        setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 400); }, 4500);
    }
};
