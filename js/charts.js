/**
 * charts.js — Chart.js 시각화 (모든 데이터는 data/history.js 에서)
 *
 * 원칙 (dataviz 가이드)
 *  - 이중 축 금지: 단위가 다른 계열은 위아래 패널로 나누고 x 기간을 공유한다.
 *  - 색은 대상에 고정: 금 = 노랑, 그 외 계열은 검증된 다크 팔레트 순서(파랑 → 주황 → 청록).
 *  - 2px 선, 점 표시 없음, 호버 시 십자선 + 툴팁, 2개 이상 계열이면 범례.
 *  - 모든 패널에 표 보기 제공 (tableHtml).
 */

const GoldCharts = (function () {
    const C = {
        gold: '#d28e05', blue: '#338ced', orange: '#e76624', aqua: '#00a888',
        grid: 'rgba(255,255,255,0.07)', axis: '#475569', text: '#9ca3af', ink: '#e5e7eb', ref: 'rgba(255,255,255,0.28)'
    };
    const FONT = 'system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif';
    const PERIOD_DAYS = { '3m': 91, '1y': 365, '3y': 365 * 3, '5y': 365 * 5 + 2 };
    const instances = {};

    // 호버 위치에 세로 십자선
    const crosshair = {
        id: 'gmCrosshair',
        afterDatasetsDraw(chart) {
            const act = chart.tooltip && chart.tooltip.getActiveElements();
            if (!act || !act.length) return;
            const x = act[0].element.x, { top, bottom } = chart.chartArea, ctx = chart.ctx;
            ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
        }
    };
    // 기준선 (예: 점수 0, ±20, ±60 / TIPS 2.0%)
    const refLines = {
        id: 'gmRefLines',
        beforeDatasetsDraw(chart, _args, opts) {
            const lines = (opts && opts.lines) || [];
            const y = chart.scales.y; if (!y || !lines.length) return;
            const { left, right } = chart.chartArea, ctx = chart.ctx;
            ctx.save(); ctx.font = `10px ${FONT}`; ctx.fillStyle = C.text;
            lines.forEach(l => {
                if (l.value < y.min || l.value > y.max) return;
                const py = y.getPixelForValue(l.value);
                ctx.strokeStyle = l.strong ? 'rgba(255,255,255,0.4)' : C.ref; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
                if (l.label) { ctx.textAlign = 'right'; ctx.fillText(l.label, right - 4, py - 3); }
            });
            ctx.restore();
        }
    };

    function ready() { return typeof Chart !== 'undefined'; }

    function slice(series, period) {
        if (!series || !series.dates.length) return { dates: [], values: [] };
        const last = series.dates[series.dates.length - 1];
        const start = GoldStore.util.addDays(last, -(PERIOD_DAYS[period] || PERIOD_DAYS['1y']));
        const i = series.dates.findIndex(d => d >= start);
        return i < 0 ? { dates: [], values: [] } : { dates: series.dates.slice(i), values: series.values.slice(i) };
    }

    /** 여러 계열을 날짜 합집합 위에 정렬 (없는 날은 null → spanGaps) */
    function align(seriesList) {
        const all = new Set();
        seriesList.forEach(s => s.dates.forEach(d => all.add(d)));
        const labels = [...all].sort();
        const data = seriesList.map(s => { const m = new Map(s.dates.map((d, i) => [d, s.values[i]])); return labels.map(d => (m.has(d) ? m.get(d) : null)); });
        return { labels, data };
    }

    const fmtTick = (d) => `${d.slice(2, 4)}.${d.slice(5, 7)}`;

    /**
     * 단일 축 라인 차트
     * spec = { series:[{label, s, color}], format(v), refs:[{value,label,strong}], reverse }
     */
    function line(canvasId, spec) {
        if (!ready()) return null;
        const el = document.getElementById(canvasId);
        if (!el) return null;
        const { labels, data } = align(spec.series.map(x => x.s));
        const datasets = spec.series.map((x, i) => ({
            label: x.label, data: data[i], borderColor: x.color, backgroundColor: x.color,
            borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 12, tension: 0, spanGaps: true,
            stepped: x.stepped || false
        }));
        const fmt = spec.format || ((v) => v);

        if (instances[canvasId]) {
            const ch = instances[canvasId];
            ch.data.labels = labels; ch.data.datasets = datasets;
            ch.options.plugins.gmRefLines.lines = spec.refs || [];
            ch.update('none');
            return ch;
        }
        instances[canvasId] = new Chart(el, {
            type: 'line',
            data: { labels, datasets },
            options: {
                responsive: true, maintainAspectRatio: false, animation: false,
                interaction: { mode: 'index', intersect: false },
                scales: {
                    x: {
                        grid: { display: false }, border: { color: C.axis },
                        ticks: { color: C.text, font: { family: FONT, size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 7, callback(v) { return fmtTick(this.getLabelForValue(v)); } }
                    },
                    y: {
                        reverse: !!spec.reverse, grid: { color: C.grid }, border: { display: false },
                        ticks: { color: C.text, font: { family: FONT, size: 10 }, maxTicksLimit: 5, callback: (v) => fmt(v) }
                    }
                },
                plugins: {
                    legend: { display: spec.series.length > 1, position: 'top', align: 'start', labels: { color: C.ink, font: { family: FONT, size: 11 }, boxWidth: 12, boxHeight: 2 } },
                    tooltip: {
                        backgroundColor: '#0b1220', borderColor: '#334155', borderWidth: 1, titleColor: C.ink, bodyColor: C.ink,
                        titleFont: { family: FONT }, bodyFont: { family: FONT },
                        callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${ctx.raw === null ? '-' : fmt(ctx.raw)}` }
                    },
                    gmRefLines: { lines: spec.refs || [] }
                }
            },
            plugins: [crosshair, refLines]
        });
        return instances[canvasId];
    }

    // ───────── 카테고리별 패널 정의 ─────────
    const col = (t, c) => GoldStore.column(t, c);
    const der = (n) => GoldStore.derived(n);
    const pct = (d = 1) => (v) => `${(+v).toFixed(d)}%`;
    const num = (d = 0) => (v) => (+v).toLocaleString('ko-KR', { maximumFractionDigits: d });
    const usd = (v) => `$${Math.round(v).toLocaleString()}`;
    const goldPanel = { title: '금 가격 (COMEX 선물, $/oz)', series: [{ label: '금', s: () => col('daily', 'gold'), color: C.gold }], format: usd };

    const PANELS = {
        realRate: [
            goldPanel,
            { title: '10년 TIPS 실질금리 (%) — 낮을수록 금에 우호적', series: [{ label: '10Y TIPS', s: () => col('daily', 'us10y_tips'), color: C.blue }], format: pct(2), refs: [{ value: 2.0, label: '2.0%' }] },
            { title: '10년 명목금리 · 기대인플레이션 (%)', series: [{ label: '10Y 명목', s: () => col('daily', 'us10y_nominal'), color: C.blue }, { label: 'BEI', s: () => der('bei_10y'), color: C.orange }], format: pct(2) }
        ],
        dollar: [
            goldPanel,
            { title: '달러 인덱스 (DXY)', series: [{ label: 'DXY', s: () => col('daily', 'dxy'), color: C.blue }], format: num(1) },
            { title: '원/달러 환율 (원)', series: [{ label: 'USD/KRW', s: () => col('daily', 'usdkrw'), color: C.blue }], format: num(0) }
        ],
        inflation: [
            { title: '물가 상승률 (전년 대비, %)', series: [{ label: 'CPI', s: () => col('monthly', 'cpi_yoy'), color: C.blue }, { label: '근원 PCE', s: () => col('monthly', 'core_pce_yoy'), color: C.orange }, { label: 'PPI', s: () => col('monthly', 'ppi_yoy'), color: C.aqua }], format: pct(1), refs: [{ value: 2, label: '연준 목표 2%' }] }
        ],
        macroLabor: [
            { title: '장단기 금리차 (%p)', series: [{ label: '10Y−2Y', s: () => der('spread_10y2y'), color: C.blue }, { label: '10Y−3M', s: () => der('spread_10y3m'), color: C.orange }], format: (v) => `${(+v).toFixed(2)}`, refs: [{ value: 0, label: '역전 경계', strong: true }] },
            { title: '실업률 (%)', series: [{ label: '실업률', s: () => col('monthly', 'unrate'), color: C.blue }], format: pct(1) },
            { title: '비농업 고용 증가, 3개월 평균 (천 명/월)', series: [{ label: 'NFP 3M 평균', s: () => der('nfp_3m'), color: C.blue }], format: num(0), refs: [{ value: 0, strong: true }] }
        ],
        riskSentiment: [
            goldPanel,
            { title: 'VIX (pt)', series: [{ label: 'VIX', s: () => col('daily', 'vix'), color: C.blue }], format: num(1), refs: [{ value: 22, label: '22' }] },
            { title: '금·주식 63일 상관계수', series: [{ label: '상관계수', s: () => der('gold_equity_corr'), color: C.blue }], format: (v) => (+v).toFixed(2), refs: [{ value: 0, strong: true }] }
        ],
        supplyDemand: [
            goldPanel,
            { title: 'COMEX 투기적 순매수 (계약, 주간)', series: [{ label: '순매수', s: () => col('weekly', 'cot_net'), color: C.blue, stepped: true }], format: num(0), refs: [{ value: 250000, label: '25만' }] },
            { title: '금 ETF(GLD+IAU) 보유량 추정 (톤) — 2026-12-10부터 누적', series: [{ label: 'ETF 톤', s: () => col('daily', 'etf_tons'), color: C.blue }], format: num(0) }
        ],
        relativeValuation: [
            { title: '금/은 비율 (배)', series: [{ label: '금/은', s: () => der('gold_silver_ratio'), color: C.blue }], format: num(1), refs: [{ value: 80, label: '80' }] },
            { title: '금/구리 비율 (배)', series: [{ label: '금/구리', s: () => der('gold_copper_ratio'), color: C.blue }], format: num(0) },
            { title: '금 / S&P500 (배)', series: [{ label: '금/S&P500', s: () => der('gold_sp500_ratio'), color: C.blue }], format: (v) => (+v).toFixed(2) }
        ]
    };

    function panelsFor(catId, period) {
        return (PANELS[catId] || []).map((p, i) => {
            const series = p.series.map(x => ({ ...x, s: slice(x.s(), period) }));
            return { ...p, id: `chart-${catId}-${i}`, series, empty: series.every(x => !x.s.dates.length) };
        });
    }

    function renderPanels(panels) {
        panels.forEach(p => { if (!p.empty) line(p.id, p); });
    }

    /** 표 보기: 마지막 12개 관측치 */
    function tableHtml(panel, rows = 12) {
        const { labels, data } = align(panel.series.map(x => x.s));
        const start = Math.max(0, labels.length - rows);
        const fmt = panel.format || ((v) => v);
        const head = panel.series.map(x => `<th class="text-right font-medium px-2 py-1">${x.label}</th>`).join('');
        const body = labels.slice(start).reverse().map((d, k) => {
            const i = labels.length - 1 - k;
            return `<tr class="border-t border-slate-800"><td class="px-2 py-1 font-mono">${d}</td>${data.map(col => `<td class="px-2 py-1 text-right font-mono">${col[i] === null ? '-' : fmt(col[i])}</td>`).join('')}</tr>`;
        }).join('');
        return `<table class="w-full text-[11px] text-slate-300"><thead class="text-slate-400"><tr><th class="text-left font-medium px-2 py-1">날짜</th>${head}</tr></thead><tbody>${body}</tbody></table>`;
    }

    // ───────── 레이더 (카테고리 점수) ─────────
    function radar(canvasId, labels, scores) {
        if (!ready()) return;
        const el = document.getElementById(canvasId);
        if (!el) return;
        if (instances[canvasId]) {
            const ch = instances[canvasId];
            ch.data.labels = labels; ch.data.datasets[0].data = scores; ch.update('none');
            return;
        }
        instances[canvasId] = new Chart(el, {
            type: 'radar',
            data: { labels, datasets: [{ label: '카테고리 점수', data: scores, backgroundColor: 'rgba(51,140,237,0.18)', borderColor: C.blue, borderWidth: 2, pointBackgroundColor: C.blue, pointRadius: 3, spanGaps: true }] },
            options: {
                responsive: true, maintainAspectRatio: false, animation: false,
                scales: {
                    r: {
                        min: -100, max: 100, angleLines: { color: C.grid }, grid: { color: C.grid },
                        pointLabels: { color: C.ink, font: { family: FONT, size: 11, weight: '600' } },
                        ticks: { color: C.text, backdropColor: 'transparent', stepSize: 50, font: { size: 9 }, callback: (v) => (v > 0 ? '+' : '') + v }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: (ctx) => ctx.raw === null ? ' 채점 가능한 지표 없음' : ` ${(ctx.raw > 0 ? '+' : '') + ctx.raw}점` } }
                }
            }
        });
    }

    // ───────── 점수 추이 ─────────
    function scoreTrend(canvasId, goldCanvasId, points, period) {
        const s = { dates: points.map(p => p.date), values: points.map(p => p.score) };
        const sl = slice(s, period);
        line(canvasId, {
            series: [{ label: '종합 점수 (자동 채점 지표만)', s: sl, color: C.blue }],
            format: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}`,
            refs: [{ value: 60, label: '+60' }, { value: 20, label: '+20' }, { value: 0, strong: true }, { value: -20, label: '−20' }, { value: -60, label: '−60' }]
        });
        if (instances[canvasId]) { instances[canvasId].options.scales.y.min = -100; instances[canvasId].options.scales.y.max = 100; instances[canvasId].update('none'); }
        line(goldCanvasId, { series: [{ label: '금', s: slice(col('daily', 'gold'), period), color: C.gold }], format: usd });
    }

    // ───────── 스파크라인 (SVG, 카드용) ─────────
    function sparkline(values, color = '#94a3b8') {
        const v = (values || []).filter(x => x !== null && Number.isFinite(x));
        if (v.length < 2) return '';
        const w = 120, h = 28, lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
        const pts = v.map((x, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(h - 2 - (x - lo) / span * (h - 4)).toFixed(1)}`);
        const [lx, ly] = pts[pts.length - 1].split(',');
        return `<svg viewBox="0 0 ${w} ${h}" class="w-full h-7" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/><circle cx="${lx}" cy="${ly}" r="2" fill="${color}"/></svg>`;
    }

    return { C, panelsFor, renderPanels, tableHtml, radar, scoreTrend, sparkline, line, instances };
})();

if (typeof window !== 'undefined') window.GoldCharts = GoldCharts;
if (typeof module !== 'undefined' && module.exports) module.exports = GoldCharts;
