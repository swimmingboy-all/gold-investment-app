/**
 * dataStore.js — 지표 정의 + 히스토리 + 수동 입력 + 실시간 시세를 합쳐 화면용 모델을 만든다.
 *
 * 모든 숫자는 여기서 한 번만 계산된다. 화면(app.js)과 알림(scripts/notify.js)은 이 모델만 쓴다.
 * build({ asOf }) 로 과거 날짜 기준 모델도 만들 수 있다 (점수 추이 계산용).
 */

const GoldStore = (function () {
    const root = typeof window !== 'undefined' ? window : globalThis;
    const DAY_MS = 86400000;
    const OZ_G = 31.1034768;
    const EMPTY = { dates: [], values: [] };

    const D = () => ({
        defs: root.GOLD_DEFS,
        rules: root.GOLD_RULES,
        hist: root.GOLD_HISTORY || { daily: { dates: [] }, weekly: { dates: [] }, monthly: { dates: [] } },
        latest: root.GOLD_LATEST || {},
        manual: root.GOLD_MANUAL || {},
        engine: root.GoldScoringEngine
    });

    // ───────── 날짜 ─────────
    const toIso = (d) => {
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    };
    const parseIso = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
    const addDays = (iso, n) => { const d = parseIso(iso); d.setDate(d.getDate() + n); return toIso(d); };
    const daysBetween = (a, b) => Math.round((parseIso(b) - parseIso(a)) / DAY_MS);
    const todayIso = () => toIso(new Date());

    // ───────── 시계열 ─────────
    const cache = {};

    function column(table, col) {
        const key = `${table}.${col}`;
        if (cache[key]) return cache[key];
        const t = D().hist[table];
        if (!t || !t[col]) return (cache[key] = EMPTY);
        const dates = [], values = [];
        t.dates.forEach((d, i) => { const v = t[col][i]; if (v !== null && v !== undefined) { dates.push(d); values.push(v); } });
        return (cache[key] = { dates, values });
    }

    /** dates[i] <= date 인 마지막 인덱스 (없으면 -1) */
    function lastIdx(s, date) {
        let lo = 0, hi = s.dates.length - 1, ans = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (s.dates[mid] <= date) { ans = mid; lo = mid + 1; } else hi = mid - 1;
        }
        return ans;
    }
    function valueAt(s, date) { const i = lastIdx(s, date); return i < 0 ? null : s.values[i]; }

    function combine(a, b, fn) {
        const bm = new Map(b.dates.map((d, i) => [d, b.values[i]]));
        const dates = [], values = [];
        a.dates.forEach((d, i) => {
            if (!bm.has(d)) return;
            const v = fn(a.values[i], bm.get(d));
            if (Number.isFinite(v)) { dates.push(d); values.push(v); }
        });
        return { dates, values };
    }

    function rollingMean(s, n) {
        const dates = [], values = [];
        for (let i = n - 1; i < s.values.length; i++) {
            let sum = 0;
            for (let k = i - n + 1; k <= i; k++) sum += s.values[k];
            dates.push(s.dates[i]); values.push(sum / n);
        }
        return { dates, values };
    }

    /** 두 가격 시계열의 일간 로그수익률 n일 롤링 상관계수 */
    function rollingCorr(a, b, n) {
        const bm = new Map(b.dates.map((d, i) => [d, b.values[i]]));
        const dates = [], ra = [], rb = [];
        let prevA = null, prevB = null;
        a.dates.forEach((d, i) => {
            if (!bm.has(d)) return;
            const x = a.values[i], y = bm.get(d);
            if (prevA !== null) { dates.push(d); ra.push(Math.log(x / prevA)); rb.push(Math.log(y / prevB)); }
            prevA = x; prevB = y;
        });
        const out = { dates: [], values: [] };
        for (let i = n - 1; i < dates.length; i++) {
            let sa = 0, sb = 0;
            for (let k = i - n + 1; k <= i; k++) { sa += ra[k]; sb += rb[k]; }
            const ma = sa / n, mb = sb / n;
            let cov = 0, va = 0, vb = 0;
            for (let k = i - n + 1; k <= i; k++) {
                const da = ra[k] - ma, db = rb[k] - mb;
                cov += da * db; va += da * da; vb += db * db;
            }
            if (va > 0 && vb > 0) { out.dates.push(dates[i]); out.values.push(cov / Math.sqrt(va * vb)); }
        }
        return out;
    }

    const DERIVE = {
        bei_10y: () => combine(column('daily', 'us10y_nominal'), column('daily', 'us10y_tips'), (n, t) => n - t),
        spread_10y2y: () => combine(column('daily', 'us10y_nominal'), column('daily', 'us2y'), (n, t) => n - t),
        spread_10y3m: () => combine(column('daily', 'us10y_nominal'), column('daily', 'us3m'), (n, t) => n - t),
        gold_silver_ratio: () => combine(column('daily', 'gold'), column('daily', 'silver'), (g, s) => g / s),
        gold_copper_ratio: () => combine(column('daily', 'gold'), column('daily', 'copper'), (g, c) => g / c),
        gold_sp500_ratio: () => combine(column('daily', 'gold'), column('daily', 'sp500'), (g, s) => g / s),
        gold_m2_ratio: () => {
            const g = column('daily', 'gold'), m2 = column('monthly', 'm2');
            if (!m2.dates.length) return EMPTY;
            const dates = [], values = [];
            g.dates.forEach((d, i) => { const m = valueAt(m2, d); if (m) { dates.push(d); values.push(g.values[i] / (m / 1000)); } });
            return { dates, values };
        },
        nfp_3m: () => rollingMean(column('monthly', 'nfp_change'), 3),
        gold_equity_corr: () => rollingCorr(column('daily', 'gold'), column('daily', 'sp500'), 63),
        gold_krw: () => combine(column('daily', 'gold'), column('daily', 'usdkrw'), (g, k) => g / OZ_G * k),
        // 국제가 환산 이론가 (원/g): KRX 날짜 d 의 15:30 KST 시점에 알려진 값 = COMEX 전일(d-1) 종가 × 당일 환율 (근사)
        krx_theo: () => {
            const k = column('daily', 'krx_gold_g'), g = column('daily', 'gold'), x = column('daily', 'usdkrw');
            const dates = [], values = [];
            k.dates.forEach(d => {
                const gv = valueAt(g, addDays(d, -1)), xv = valueAt(x, d);
                if (gv && xv) { dates.push(d); values.push(gv / OZ_G * xv); }
            });
            return { dates, values };
        },
        kimchi_premium: () => combine(column('daily', 'krx_gold_g'), derived('krx_theo'), (k, t) => (k / t - 1) * 100)
    };

    function derived(name) {
        const key = `derive.${name}`;
        if (!cache[key]) cache[key] = DERIVE[name] ? DERIVE[name]() : EMPTY;
        return cache[key];
    }

    function seriesFor(def) {
        if (!def || !def.input) return EMPTY;
        if (def.input.table) return column(def.input.table, def.input.col);
        if (def.input.derive) return derived(def.input.derive);
        return EMPTY;
    }

    // ───────── 지표 평가 ─────────
    const PERIOD_LABEL = { 91: '3개월', 182: '6개월', 365: '1년' };

    function fmt(v, dec) {
        if (v === null || v === undefined || !Number.isFinite(v)) return '-';
        return v.toLocaleString('ko-KR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }
    function signed(v, dec) { return (v > 0 ? '+' : '') + fmt(v, dec); }

    function bandText(rule, metric, def) {
        if (!rule || rule.type === 'none' || metric === null) return '';
        const cuts = rule.cuts;
        let i = 0;
        while (i < cuts.length && metric >= cuts[i]) i++;
        const isChange = rule.type === 'change';
        const unit = isChange ? (rule.mode === 'pct' ? '%' : (def.unit === '%' ? '%p' : def.unit)) : def.unit;
        const dec = (x) => { const s = String(x); return s.includes('.') ? Math.min(2, s.split('.')[1].length) : 0; };
        const f = (x) => (isChange ? signed(x, dec(x)) : fmt(x, dec(x))) + unit;
        if (i === 0) return `${f(cuts[0])} 미만`;
        if (i === cuts.length) return `${f(cuts[cuts.length - 1])} 이상`;
        return `${f(cuts[i - 1])} ~ ${f(cuts[i])}`;
    }

    function metricLabel(rule) {
        if (!rule || rule.type !== 'change') return '';
        if (rule.basis === 'prev') return '직전 발표 대비';
        return `${PERIOD_LABEL[rule.days] || rule.days + '일'} 변화`;
    }

    function evaluate(def, cat, ctx) {
        const { rules, manual, engine } = D();
        const rule = rules.rules[def.id] || { type: 'none' };
        const ref = ctx.asOf || todayIso();
        const rec = {
            id: def.id, categoryId: cat.id, def, rule,
            value: null, valueDate: null, period: null, prev: null, change: null,
            metric: null, score: null, scorable: false, status: 'missing',
            ageDays: null, overridden: false, manual: !!(def.input && def.input.manual), verified: true,
            band: '', metricLabel: metricLabel(rule), spark: null
        };

        let series = null;
        if (rec.manual) {
            const m = manual[def.id];
            if (!m || ctx.autoOnly) return rec;
            rec.value = m.value; rec.prev = (m.prev ?? null); rec.valueDate = m.asOf; rec.period = m.period;
            rec.verified = m.verified !== false; rec.source = m.source;
        } else {
            series = seriesFor(def);
            const i = lastIdx(series, ref);
            if (i < 0) return rec;
            rec.value = series.values[i]; rec.valueDate = series.dates[i];
            rec.prev = i > 0 ? series.values[i - 1] : null;
            if (ctx.withSpark) {
                const n = def.freq === 'monthly' ? 24 : (def.freq === 'weekly' ? 52 : 126);
                rec.spark = series.values.slice(Math.max(0, i - n + 1), i + 1);
            }
        }
        if (rec.prev !== null && rec.value !== null) rec.change = rec.value - rec.prev;

        if (ctx.overrides && ctx.overrides[def.id] !== undefined) {
            rec.value = ctx.overrides[def.id];
            rec.overridden = true;
        }

        // 채점 기준값(metric)
        if (rule.type === 'level') {
            rec.metric = rec.value;
        } else if (rule.type === 'change') {
            let base = null;
            if (rule.basis === 'prev') base = rec.prev;
            else if (series) {
                const j = lastIdx(series, addDays(rec.valueDate, -rule.days));
                if (j >= 0 && daysBetween(series.dates[j], addDays(rec.valueDate, -rule.days)) <= Math.max(10, rule.days * 0.15)) base = series.values[j];
            }
            if (base !== null && base !== 0) {
                rec.metric = rule.mode === 'pct' ? (rec.value / base - 1) * 100 : rec.value - base;
            }
        }

        rec.displayValue = def.display === 'metric' ? rec.metric : rec.value;
        rec.ageDays = rec.valueDate ? daysBetween(rec.valueDate, ref) : null;
        const limit = rules.staleDays[def.freq] || 30;
        const stale = !rec.overridden && rec.ageDays !== null && rec.ageDays > limit;

        if (rule.type === 'none') {
            rec.status = 'display';
        } else if (rec.metric === null) {
            rec.status = 'insufficient';
        } else {
            rec.score = engine.scoreMetric(rule, rec.metric);
            rec.band = bandText(rule, rec.metric, def);
            rec.status = stale ? 'stale' : 'ok';
            rec.scorable = !stale;
        }
        return rec;
    }

    function build(opts = {}) {
        const { defs } = D();
        const ctx = { asOf: opts.asOf || null, overrides: opts.overrides || {}, autoOnly: !!opts.autoOnly, withSpark: !!opts.withSpark };
        const categories = defs.categories.map(cat => ({
            ...cat,
            indicators: cat.indicators.map(def => evaluate(def, cat, ctx))
        }));
        const records = categories.flatMap(c => c.indicators);
        const byId = Object.fromEntries(records.map(r => [r.id, r]));
        return { asOf: ctx.asOf || todayIso(), categories, records, byId };
    }

    // ───────── 시세 · 레인지 · 추세 ─────────
    let live = null; // { gold, silver, usdkrw, at(ISO) } — 브라우저 실시간 동기화 결과

    function setLive(obj) { live = obj; }
    function getLive() { return live; }

    function market(overrides = {}) {
        const { latest } = D();
        const spot = latest.spot || {};
        const gHist = column('daily', 'gold');
        const kHist = column('daily', 'usdkrw');
        const useLive = !!live && (!spot.asOf || Date.parse(live.at) > Date.parse(spot.asOf));

        const gold = (useLive && live.gold) || spot.gold || gHist.values[gHist.values.length - 1] || null;
        const baseKrw = (useLive && live.usdkrw) || spot.usdkrw || kHist.values[kHist.values.length - 1] || null;
        const usdkrw = overrides.usdkrw !== undefined ? overrides.usdkrw : baseKrw;
        const goldKRW_g = gold && usdkrw ? Math.round(gold / OZ_G * usdkrw) : null;

        const last = (s) => s.values.length ? s.values[s.values.length - 1] : null;
        const tips = overrides.us10y_tips !== undefined ? overrides.us10y_tips : last(column('daily', 'us10y_tips'));
        const dxy = overrides.dxy !== undefined ? overrides.dxy : last(column('daily', 'dxy'));

        // 기간 레인지 (봇이 받은 고가/저가) + 현재가 위치
        const ranges = {};
        Object.entries(latest.ranges || {}).forEach(([k, r]) => {
            if (!gold || !r || !(r.high > r.low)) return;
            ranges[k] = {
                high: r.high, low: r.low,
                vsHigh: (gold / r.high - 1) * 100,
                vsLow: (gold / r.low - 1) * 100,
                pos: Math.max(0, Math.min(100, (gold - r.low) / (r.high - r.low) * 100))
            };
        });

        // 가격 추세 (COMEX 선물 종가 기준, 표시 전용)
        let trend = null;
        const n = gHist.values.length;
        if (n >= 200) {
            const lastG = gHist.values[n - 1], lastD = gHist.dates[n - 1];
            const ma = (k) => gHist.values.slice(n - k).reduce((a, b) => a + b, 0) / k;
            const ret = (days) => { const v = valueAt(gHist, addDays(lastD, -days)); return v ? (lastG / v - 1) * 100 : null; };
            const ma200 = ma(200), ma50 = ma(50);
            trend = { last: lastG, date: lastD, ma50, ma200, vsMa200: (lastG / ma200 - 1) * 100, ret1m: ret(30), ret3m: ret(91), ret1y: ret(365) };
        }

        // 원/달러 1년 범위 내 위치 & 원화 금값 3개월 변화 분해
        let krw = null;
        if (kHist.values.length && usdkrw) {
            const lastD = kHist.dates[kHist.dates.length - 1];
            const yr = kHist.values.slice(lastIdx(kHist, addDays(lastD, -365)) + 1);
            const lo = Math.min(...yr), hi = Math.max(...yr);
            const pctile = yr.filter(v => v <= usdkrw).length / yr.length * 100;
            const gk = derived('gold_krw');
            const decomp = (days) => {
                const ld = gk.dates[gk.dates.length - 1];
                if (!ld) return null;
                const d0 = addDays(ld, -days);
                const g0 = valueAt(gHist, d0), k0 = valueAt(kHist, d0);
                const g1 = valueAt(gHist, ld), k1 = valueAt(kHist, ld);
                if (!g0 || !k0) return null;
                const rUsd = g1 / g0 - 1, rFx = k1 / k0 - 1;
                return { usd: rUsd * 100, fx: rFx * 100, krw: ((1 + rUsd) * (1 + rFx) - 1) * 100 };
            };
            krw = { lo1y: lo, hi1y: hi, pctile1y: pctile, decomp3m: decomp(91), decomp1y: decomp(365) };
        }

        // KRX 금현물 실거래가 & 김치 프리미엄
        let krx = null;
        const kp = derived('kimchi_premium');
        if (kp.values.length) {
            const i = kp.values.length - 1, d = kp.dates[i];
            const yr = kp.values.slice(lastIdx(kp, addDays(d, -365)) + 1);
            krx = {
                date: d, price: valueAt(column('daily', 'krx_gold_g'), d), theo: valueAt(derived('krx_theo'), d), premium: kp.values[i],
                avg1y: yr.reduce((a, b) => a + b, 0) / yr.length, min1y: Math.min(...yr), max1y: Math.max(...yr)
            };
        }

        return {
            krx,
            gold, usdkrw, goldKRW_g, goldKRW_don: goldKRW_g ? Math.round(goldKRW_g * 3.75) : null,
            silver: (useLive && live.silver) || spot.silver || null,
            dxy, us10y: last(column('daily', 'us10y_nominal')), us10yTips: tips,
            priceSource: useLive ? 'live' : (spot.gold ? 'bot' : 'history'),
            priceAt: useLive ? live.at : spot.asOf,
            updatedAtKst: latest.generatedAtKst || null,
            generatedAt: latest.generatedAt || null,
            sources: latest.sources || {},
            ranges, trend, krw
        };
    }

    // ───────── 점수 추이 & 등급별 사후 수익률 ─────────
    function scoreHistory(weights, { stepDays = 7, years = 5 } = {}) {
        const g = column('daily', 'gold');
        if (!g.dates.length) return [];
        const end = g.dates[g.dates.length - 1];
        let d = addDays(end, -365 * years);
        if (d < g.dates[0]) d = g.dates[0];
        const out = [];
        const { engine } = D();
        while (d <= end) {
            const model = build({ asOf: d, autoOnly: true });
            const res = engine.evaluate(model.records, weights);
            out.push({ date: d, score: res.finalScore, signal: res.signal.type, gold: valueAt(g, d), coverage: res.coverage });
            d = addDays(d, stepDays);
        }
        return out;
    }

    function gradeOutcomes(points) {
        const g = column('daily', 'gold');
        const last = g.dates[g.dates.length - 1];
        const groups = {};
        points.forEach(p => {
            const fwd = (days) => {
                const target = addDays(p.date, days);
                if (target > last || !p.gold) return null;
                const v = valueAt(g, target);
                return v ? (v / p.gold - 1) * 100 : null;
            };
            const grp = groups[p.signal] || (groups[p.signal] = { n: 0, r1: [], r3: [] });
            grp.n++;
            const a = fwd(30), b = fwd(91);
            if (a !== null) grp.r1.push(a);
            if (b !== null) grp.r3.push(b);
        });
        const avg = (xs) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
        const hit = (xs) => xs.length ? xs.filter(x => x > 0).length / xs.length * 100 : null;
        return Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, {
            weeks: v.n, avg1m: avg(v.r1), avg3m: avg(v.r3), hit3m: hit(v.r3), n3m: v.r3.length
        }]));
    }

    // ───────── 발표 일정 (FOMC: 연준 공식 / 고용·CPI·PPI·PCE: FRED 공식 일정, 없으면 추정) ─────────
    function calendarEvents(today = todayIso()) {
        const { defs, latest } = D();
        const events = [];
        const fomc = (defs.fomcDecisionDates || []).find(d => d >= today);
        if (fomc) events.push({ id: 'fomc', short: 'FOMC 금리 결정', name: '미국 FOMC 금리 결정 & 기자회견', date: fomc, impact: 5, exact: true, note: '연준 공식 일정' });

        const seen = new Set();
        (latest.calendar || []).filter(e => e.date >= today).forEach(e => {
            if (seen.has(e.id)) return;
            seen.add(e.id);
            events.push({ ...e, exact: true, note: 'FRED 공식 발표 일정' });
        });

        const t = parseIso(today);
        const nextMatch = (fn) => { for (let k = 0; k < 3; k++) { const d = fn(t.getFullYear(), t.getMonth() + k); if (d && d >= today) return d; } return null; };
        const firstFriday = (y, m) => {
            for (let d = 1; d <= 7; d++) {
                const dt = new Date(y, m, d);
                if (dt.getDay() !== 5) continue;
                if (dt.getMonth() === 0 && d === 1) dt.setDate(8);        // 1월 1일(신정)이면 다음 주 금요일
                if (dt.getMonth() === 6 && d === 4) dt.setDate(3);        // 7월 4일(독립기념일)이면 전날 목요일
                return toIso(dt);
            }
            return null;
        };
        const midWeekday = (y, m) => { const dt = new Date(y, m, 12); while (dt.getDay() === 0 || dt.getDay() === 6) dt.setDate(dt.getDate() + 1); return toIso(dt); };
        if (!seen.has('nfp')) events.push({ id: 'nfp', short: '고용보고서 (추정)', name: '미국 고용보고서 (비농업 고용 · 실업률)', date: nextMatch(firstFriday), impact: 4, exact: false, note: '통상 매월 첫째 금요일 — 추정' });
        if (!seen.has('cpi')) events.push({ id: 'cpi', short: 'CPI (추정)', name: '미국 소비자물가 (CPI)', date: nextMatch(midWeekday), impact: 4, exact: false, note: '통상 매월 중순 — 추정' });

        const wgc = (defs.wgcReportDates || []).find(d => d >= today);
        if (wgc) events.push({ id: 'wgc', short: 'WGC 수요 보고서', name: 'WGC 금 수요 동향 분기 보고서', date: wgc, impact: 4, exact: false, note: '대략적 시기 — WGC 사이트 확인' });

        return events.filter(e => e.date).map(e => ({ ...e, dDay: daysBetween(today, e.date) })).sort((a, b) => a.dDay - b.dDay);
    }

    return {
        build, market, setLive, getLive, scoreHistory, gradeOutcomes, calendarEvents,
        column, derived, seriesFor, valueAt, lastIdx,
        util: { toIso, parseIso, addDays, daysBetween, todayIso, fmt, signed }
    };
})();

if (typeof window !== 'undefined') window.GoldStore = GoldStore;
if (typeof module !== 'undefined' && module.exports) module.exports = GoldStore;
