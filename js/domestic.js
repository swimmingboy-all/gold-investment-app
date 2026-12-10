/**
 * domestic.js — 국내(원화) 투자자 기능
 *   1) KRX 금현물 실거래가 & 김치 프리미엄
 *   2) 원화 금값 = 국제 금값 × 환율 분해
 *   3) 투자 수단별 세후 수익 계산기
 *   4) 내 보유 현황 (이 브라우저 localStorage 에만 저장 — 저장소에 커밋되지 않음)
 *
 * 계산 함수(netResult, positions)는 화면과 분리된 순수 함수라 tests/ 에서 검증한다.
 */

const GoldDomestic = (function () {
    const COST_KEY = 'gold_matrix_vehicle_costs_v1';
    const PF_KEY = 'gold_matrix_portfolio_v1';
    const TARGET_KEY = 'gold_matrix_target_v1';

    // 수수료·보수는 대략적인 가정치(사용자가 화면에서 수정). 세율은 2026-12 기준 일반적으로 알려진 규정 — 투자 전 확인 필요.
    const VEHICLES = [
        { id: 'krx', name: 'KRX 금현물', buy: 0.25, sell: 0.25, annual: 0, taxRate: 0, allowance: 0,
            taxNote: '매매차익 비과세. 실물로 인출하면 부가세 10%와 인출 수수료가 붙습니다.' },
        { id: 'kr_etf', name: '국내 상장 금 ETF', buy: 0.02, sell: 0.02, annual: 0.3, taxRate: 15.4, allowance: 0,
            taxNote: '매매차익에 배당소득세 15.4%, 금융소득종합과세 합산 대상. ISA·연금계좌에서는 과세가 다릅니다.' },
        { id: 'us_etf', name: '해외 상장 금 ETF (GLD·IAU 등)', buy: 0.5, sell: 0.5, annual: 0.4, taxRate: 22, allowance: 2500000,
            taxNote: '해외주식 양도소득세 22%, 연 250만 원 기본공제(다른 해외주식 손익과 합산). 매매 수수료에 환전 비용 포함 가정.' },
        { id: 'bank', name: '골드뱅킹 (은행 금 통장)', buy: 1.0, sell: 1.0, annual: 0, taxRate: 15.4, allowance: 0,
            taxNote: '매매차익에 배당소득세 15.4%. 사고팔 때 은행 스프레드가 붙습니다.' },
        { id: 'bar', name: '실물 골드바', buy: 13, sell: 3, annual: 0, taxRate: 0, allowance: 0,
            taxNote: '매입 시 부가세 10%와 판매 수수료를 냅니다(매입 비용에 포함 가정). 매매차익은 비과세.' }
    ];

    // ───────── 순수 계산 ─────────

    /**
     * 투자 수단별 세후 결과
     * @param v       { buy, sell, annual, taxRate, allowance } (% 단위, allowance 는 원)
     * @param amount  투자 원금 (원)
     * @param ret     기간 중 원화 금값 변화율 (%)
     * @param years   보유 기간 (년)
     */
    function netResult(v, amount, ret, years) {
        const exposure = amount / (1 + v.buy / 100);                 // 매입 비용을 낸 뒤 실제 금 노출액
        const grown = exposure * (1 + ret / 100) * Math.pow(1 - v.annual / 100, years);
        const proceeds = grown * (1 - v.sell / 100);
        const gain = proceeds - amount;
        const taxable = Math.max(0, gain - v.allowance);
        const tax = gain > 0 ? taxable * v.taxRate / 100 : 0;
        const net = gain - tax;
        return { proceeds, gain, tax, net, netPct: net / amount * 100, costs: exposure * (1 + ret / 100) - proceeds };
    }

    /**
     * 매매 기록 → 수단별 보유량·평균단가·실현손익 (이동평균법)
     * trade = { id, date, vehicle, side: 'buy'|'sell', grams, price(원/g), fee(원) }
     */
    function positions(trades) {
        const pos = {}, errors = [];
        [...trades].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach(t => {
            const p = pos[t.vehicle] || (pos[t.vehicle] = { grams: 0, cost: 0, realized: 0, invested: 0 });
            const fee = +t.fee || 0;
            if (t.side === 'buy') {
                p.grams += t.grams;
                p.cost += t.grams * t.price + fee;
                p.invested += t.grams * t.price + fee;
            } else {
                if (t.grams > p.grams + 1e-9) { errors.push(`${t.date} 매도 ${t.grams}g 가 보유량 ${p.grams.toFixed(2)}g 보다 많습니다`); return; }
                const avg = p.grams ? p.cost / p.grams : 0;
                p.realized += t.grams * t.price - fee - avg * t.grams;
                p.cost -= avg * t.grams;
                p.grams -= t.grams;
            }
        });
        Object.values(pos).forEach(p => { p.avg = p.grams > 1e-9 ? p.cost / p.grams : null; if (p.grams < 1e-9) { p.grams = 0; p.cost = 0; } });
        return { pos, errors };
    }

    // ───────── 저장 ─────────
    const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
    const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } };

    function vehicles() {
        const saved = load(COST_KEY, {});
        return VEHICLES.map(v => ({ ...v, ...(saved[v.id] || {}) }));
    }

    // ───────── 화면 ─────────
    let calc = { amount: 10000000, ret: 10, years: 1 };

    const fmt = (v, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }));
    const sg = (v, d = 1) => (v === null || !Number.isFinite(v) ? '-' : (v > 0 ? '+' : '') + fmt(v, d));
    const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    /** 현재 1g 기준가: KRX 실거래가(있으면) → 국제가 환산 */
    function refPrice(m) {
        return m.krx ? { price: m.krx.price, label: `KRX 종가 (${m.krx.date})` } : { price: m.goldKRW_g, label: '국제가 환산 (KRX 데이터 없음)' };
    }

    /** 특정 날짜의 1g 기준가 (매수 기록 입력 시 자동 채움) */
    function priceOn(date) {
        const k = GoldStore.column('daily', 'krx_gold_g');
        const i = GoldStore.lastIdx(k, date);
        if (i >= 0 && GoldStore.util.daysBetween(k.dates[i], date) <= 7) return Math.round(k.values[i]);
        const g = GoldStore.valueAt(GoldStore.column('daily', 'gold'), date), x = GoldStore.valueAt(GoldStore.column('daily', 'usdkrw'), date);
        return g && x ? Math.round(g / 31.1034768 * x) : null;
    }

    function sectionKrx(m) {
        if (!m.krx) {
            const note = (m.sources.krx && m.sources.krx.note) || '수집 기록 없음';
            return `<div class="glass-card rounded-2xl p-5">
                <h3 class="text-sm font-bold text-white mb-2">KRX 금현물 실거래가 · 김치 프리미엄</h3>
                <p class="text-xs text-slate-300">아직 KRX 데이터가 없습니다. 원화 환산 이론가는 <strong class="text-amber-300">${fmt(m.goldKRW_g)}원/g</strong>입니다.</p>
                <p class="text-[11px] text-slate-400 mt-2">공공데이터포털에서 '금융위원회_일반상품시세정보' 활용 신청 후 받은 키를 GitHub Secret <code class="text-amber-300">DATA_GO_KR_KEY</code>로 등록하면 다음 수집부터 채워집니다. 현재 상태: ${e(note)}</p>
            </div>`;
        }
        const k = m.krx;
        const hot = k.premium >= 3;
        return `<div class="glass-card rounded-2xl p-5">
            <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800 mb-3">
                <h3 class="text-sm font-bold text-white">KRX 금현물 실거래가 · 김치 프리미엄</h3>
                <span class="text-[11px] text-slate-400">기준일 ${k.date} · 데이터는 다음 영업일 오후에 제공</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3 text-xs">
                <div class="bg-slate-900/70 p-3 rounded-xl border border-slate-800"><div class="text-slate-400">KRX 금 1g 종가</div><div class="text-2xl font-black text-amber-400 mt-1">${fmt(k.price)}원</div></div>
                <div class="bg-slate-900/70 p-3 rounded-xl border border-slate-800"><div class="text-slate-400">국제가 환산 이론가</div><div class="text-2xl font-black text-slate-100 mt-1">${fmt(k.theo)}원</div><div class="text-[10px] text-slate-500 mt-1">COMEX 전일 종가 × 당일 환율 (근사)</div></div>
                <div class="bg-slate-900/70 p-3 rounded-xl border ${hot ? 'border-rose-500/40' : 'border-slate-800'}"><div class="text-slate-400">김치 프리미엄</div><div class="text-2xl font-black mt-1 ${hot ? 'text-rose-300' : 'text-slate-100'}">${sg(k.premium, 2)}%</div>
                    <div class="text-[10px] text-slate-400 mt-1">1년 평균 ${sg(k.avg1y, 2)}% · 범위 ${sg(k.min1y, 1)} ~ ${sg(k.max1y, 1)}%</div></div>
            </div>
            ${hot ? '<p class="text-xs text-rose-200 bg-rose-500/10 border border-rose-500/30 rounded-lg p-2 mb-3">국내 금값이 국제가보다 3% 이상 비쌉니다. 이 상태에서 사면 프리미엄이 줄어들 때 국제 금값과 별개로 손실이 날 수 있습니다.</p>' : ''}
            <h4 class="text-xs font-semibold text-slate-200 mb-2">김치 프리미엄 추이 (%, 최근 1년)</h4>
            <div class="h-48 relative"><canvas id="dom-kimchi" aria-label="김치 프리미엄 추이"></canvas></div>
            <details class="mt-2 text-[11px] text-slate-400"><summary>표로 보기 (최근 12개)</summary><div class="mt-2 overflow-x-auto" id="dom-kimchi-table"></div></details>
        </div>`;
    }

    function sectionDecomp(m) {
        const k = m.krw;
        const row = (label, d) => d ? `<tr class="border-t border-slate-800"><td class="px-2 py-1.5">${label}</td><td class="px-2 py-1.5 text-right font-mono font-bold text-amber-300">${sg(d.krw)}%</td><td class="px-2 py-1.5 text-right font-mono">${sg(d.usd)}%</td><td class="px-2 py-1.5 text-right font-mono">${sg(d.fx)}%</td></tr>` : '';
        return `<div class="glass-card rounded-2xl p-5">
            <div class="pb-3 border-b border-slate-800 mb-3">
                <h3 class="text-sm font-bold text-white">원화 금값 분해 — 국제 금값 × 환율</h3>
                <p class="text-[11px] text-slate-400 mt-0.5">원화 금값 변화 = (1 + 국제 금값 변화) × (1 + 환율 변화) − 1. COMEX 선물 종가 × USD/KRW 기준.</p>
            </div>
            <table class="w-full text-xs text-slate-300 mb-4"><thead class="text-[11px] text-slate-400"><tr><th class="text-left px-2 py-1 font-medium">기간</th><th class="text-right px-2 py-1 font-medium">원화 금값</th><th class="text-right px-2 py-1 font-medium">국제 금값 (달러)</th><th class="text-right px-2 py-1 font-medium">환율</th></tr></thead>
            <tbody>${k ? row('최근 3개월', k.decomp3m) + row('최근 1년', k.decomp1y) : '<tr><td class="px-2 py-2 text-slate-500" colspan="4">데이터 없음</td></tr>'}</tbody></table>
            <h4 class="text-xs font-semibold text-slate-200 mb-2">1년 전 = 100 으로 맞춘 금값 (달러 기준 vs 원화 기준)</h4>
            <div class="h-48 relative"><canvas id="dom-index" aria-label="달러 기준 금값과 원화 기준 금값 지수"></canvas></div>
            <details class="mt-2 text-[11px] text-slate-400"><summary>표로 보기 (최근 12개)</summary><div class="mt-2 overflow-x-auto" id="dom-index-table"></div></details>
        </div>`;
    }

    function sectionCalc() {
        const vs = vehicles();
        const rows = vs.map(v => {
            const r = netResult(v, calc.amount, calc.ret, calc.years);
            const inp = (f, step) => `<input type="number" step="${step}" min="0" data-veh="${v.id}" data-field="${f}" value="${v[f]}" class="w-16 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-right font-mono text-[11px]">`;
            return `<tr class="border-t border-slate-800 align-top">
                <td class="px-2 py-2"><strong class="text-slate-100">${e(v.name)}</strong><div class="text-[10px] text-slate-400 mt-0.5 max-w-xs">${e(v.taxNote)}</div></td>
                <td class="px-2 py-2 text-right">${inp('buy', 0.01)}%</td>
                <td class="px-2 py-2 text-right">${inp('sell', 0.01)}%</td>
                <td class="px-2 py-2 text-right">${inp('annual', 0.01)}%</td>
                <td class="px-2 py-2 text-right font-mono">${fmt(v.taxRate, 1)}%${v.allowance ? `<div class="text-[10px] text-slate-500">공제 ${fmt(v.allowance / 10000)}만</div>` : ''}</td>
                <td class="px-2 py-2 text-right font-mono">${fmt(r.costs)}</td>
                <td class="px-2 py-2 text-right font-mono">${fmt(r.tax)}</td>
                <td class="px-2 py-2 text-right font-mono font-bold ${r.net >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${sg(r.net, 0)}<div class="text-[10px] font-normal text-slate-400">${sg(r.netPct, 2)}%</div></td>
            </tr>`;
        }).join('');
        const num = (id, val, step, label, unit) => `<label class="flex items-center gap-2"><span class="text-slate-400">${label}</span><input id="${id}" type="number" step="${step}" value="${val}" class="w-28 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right font-mono">${unit}</label>`;
        return `<div class="glass-card rounded-2xl p-5" id="dom-calc">
            <div class="pb-3 border-b border-slate-800 mb-3">
                <h3 class="text-sm font-bold text-white">투자 수단별 세후 수익 비교</h3>
                <p class="text-[11px] text-slate-400 mt-0.5">수수료·보수는 대략적인 가정치이니 본인 조건으로 고쳐 쓰세요(이 브라우저에 저장). 세율은 2026년 12월 기준 일반 규정으로, 개인 상황(금융소득종합과세, ISA·연금계좌 등)과 법 개정에 따라 다릅니다.</p>
            </div>
            <div class="flex flex-wrap gap-4 text-xs mb-3">
                ${num('calc-amount', calc.amount, 1000000, '투자금', '원')}
                ${num('calc-ret', calc.ret, 1, '원화 금값 변화', '%')}
                ${num('calc-years', calc.years, 0.5, '보유 기간', '년')}
            </div>
            <div class="overflow-x-auto"><table class="w-full text-xs text-slate-300 min-w-[760px]">
                <thead class="text-[11px] text-slate-400"><tr>
                    <th class="text-left px-2 py-1 font-medium">수단</th><th class="text-right px-2 py-1 font-medium">매입 비용</th><th class="text-right px-2 py-1 font-medium">매도 비용</th>
                    <th class="text-right px-2 py-1 font-medium">연 보수</th><th class="text-right px-2 py-1 font-medium">세율</th><th class="text-right px-2 py-1 font-medium">비용 합계(원)</th>
                    <th class="text-right px-2 py-1 font-medium">세금(원)</th><th class="text-right px-2 py-1 font-medium">세후 손익(원)</th></tr></thead>
                <tbody>${rows}</tbody></table></div>
            <div class="flex items-center justify-between mt-2 text-[11px] text-slate-500">
                <span>공식 확인: <a class="text-cyan-400 hover:underline" href="https://open.krx.co.kr" target="_blank" rel="noopener noreferrer">KRX 금시장 ↗</a> · <a class="text-cyan-400 hover:underline" href="https://www.nts.go.kr" target="_blank" rel="noopener noreferrer">국세청 ↗</a></span>
                <button id="calc-reset" class="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 hover:text-white">가정치 초기화</button>
            </div>
        </div>`;
    }

    function sectionPortfolio(m) {
        const trades = load(PF_KEY, []);
        const target = load(TARGET_KEY, { assets: 0, pct: 10 });
        const { pos, errors } = positions(trades);
        const ref = refPrice(m);
        const names = Object.fromEntries(VEHICLES.map(v => [v.id, v.name]));
        let totGrams = 0, totCost = 0, totValue = 0, totReal = 0;
        const posRows = Object.entries(pos).map(([id, p]) => {
            const value = p.grams * (ref.price || 0);
            totGrams += p.grams; totCost += p.cost; totValue += value; totReal += p.realized;
            const unreal = value - p.cost;
            return `<tr class="border-t border-slate-800"><td class="px-2 py-1">${e(names[id] || id)}</td><td class="px-2 py-1 text-right font-mono">${fmt(p.grams, 2)}</td>
                <td class="px-2 py-1 text-right font-mono">${p.avg ? fmt(p.avg) : '-'}</td><td class="px-2 py-1 text-right font-mono">${fmt(value)}</td>
                <td class="px-2 py-1 text-right font-mono ${unreal >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${p.grams ? sg(unreal, 0) + ` (${sg(unreal / p.cost * 100, 1)}%)` : '-'}</td>
                <td class="px-2 py-1 text-right font-mono">${sg(p.realized, 0)}</td></tr>`;
        }).join('');
        const tradeRows = [...trades].sort((a, b) => (a.date < b.date ? 1 : -1)).map(t => `
            <tr class="border-t border-slate-800"><td class="px-2 py-1 font-mono">${e(t.date)}</td><td class="px-2 py-1">${e(names[t.vehicle] || t.vehicle)}</td>
            <td class="px-2 py-1 ${t.side === 'buy' ? 'text-emerald-300' : 'text-rose-300'}">${t.side === 'buy' ? '매수' : '매도'}</td>
            <td class="px-2 py-1 text-right font-mono">${fmt(t.grams, 2)}g</td><td class="px-2 py-1 text-right font-mono">${fmt(t.price)}</td><td class="px-2 py-1 text-right font-mono">${fmt(t.fee)}</td>
            <td class="px-2 py-1 text-right"><button data-del="${e(t.id)}" class="text-slate-500 hover:text-rose-300" aria-label="삭제">✕</button></td></tr>`).join('');
        const weight = target.assets > 0 ? totValue / target.assets * 100 : null;
        const gap = target.assets > 0 ? target.assets * target.pct / 100 - totValue : null;
        const today = GoldStore.util.todayIso();
        return `<div class="glass-card rounded-2xl p-5" id="dom-portfolio">
            <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800 mb-3">
                <div><h3 class="text-sm font-bold text-white">내 보유 현황</h3>
                <p class="text-[11px] text-slate-400 mt-0.5">이 브라우저에만 저장되고 GitHub 에는 올라가지 않습니다. 평가 기준가: ${e(ref.label)} ${fmt(ref.price)}원/g. ETF 는 금 1g 환산량으로 기록하세요.</p></div>
                <div class="flex gap-1.5 text-[11px]">
                    <button id="pf-export" class="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-slate-300 hover:text-white">내보내기 (JSON)</button>
                    <label class="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer">가져오기<input id="pf-import" type="file" accept="application/json" class="hidden"></label>
                </div>
            </div>
            <form id="pf-form" class="grid grid-cols-2 md:grid-cols-7 gap-2 text-xs mb-3 items-end">
                <label class="flex flex-col gap-1"><span class="text-slate-400">날짜</span><input name="date" type="date" value="${today}" max="${today}" required class="bg-slate-900 border border-slate-700 rounded px-2 py-1"></label>
                <label class="flex flex-col gap-1"><span class="text-slate-400">수단</span><select name="vehicle" class="bg-slate-900 border border-slate-700 rounded px-2 py-1">${VEHICLES.map(v => `<option value="${v.id}">${e(v.name)}</option>`).join('')}</select></label>
                <label class="flex flex-col gap-1"><span class="text-slate-400">구분</span><select name="side" class="bg-slate-900 border border-slate-700 rounded px-2 py-1"><option value="buy">매수</option><option value="sell">매도</option></select></label>
                <label class="flex flex-col gap-1"><span class="text-slate-400">수량 (g)</span><input name="grams" type="number" step="0.01" min="0.01" required class="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right"></label>
                <label class="flex flex-col gap-1"><span class="text-slate-400">단가 (원/g)</span><input name="price" type="number" step="1" min="1" required value="${priceOn(today) || ''}" class="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right"></label>
                <label class="flex flex-col gap-1"><span class="text-slate-400">수수료 (원)</span><input name="fee" type="number" step="1" min="0" value="0" class="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right"></label>
                <button type="submit" class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold">기록 추가</button>
            </form>
            ${errors.length ? `<p class="text-xs text-rose-300 mb-2">${errors.map(e).join('<br>')}</p>` : ''}
            ${trades.length ? `
            <div class="overflow-x-auto mb-3"><table class="w-full text-xs text-slate-300 min-w-[620px]"><thead class="text-[11px] text-slate-400"><tr>
                <th class="text-left px-2 py-1 font-medium">수단</th><th class="text-right px-2 py-1 font-medium">보유 (g)</th><th class="text-right px-2 py-1 font-medium">평균단가</th>
                <th class="text-right px-2 py-1 font-medium">평가액</th><th class="text-right px-2 py-1 font-medium">평가손익</th><th class="text-right px-2 py-1 font-medium">실현손익</th></tr></thead>
                <tbody>${posRows}</tbody>
                <tfoot><tr class="border-t-2 border-slate-600 font-bold text-slate-100"><td class="px-2 py-1">합계</td><td class="px-2 py-1 text-right font-mono">${fmt(totGrams, 2)}</td><td></td>
                <td class="px-2 py-1 text-right font-mono">${fmt(totValue)}</td><td class="px-2 py-1 text-right font-mono">${sg(totValue - totCost, 0)}</td><td class="px-2 py-1 text-right font-mono">${sg(totReal, 0)}</td></tr></tfoot></table></div>` : '<p class="text-xs text-slate-500 mb-3">아직 기록이 없습니다.</p>'}
            <div class="flex flex-wrap items-center gap-3 text-xs bg-slate-900/60 border border-slate-800 rounded-xl p-3 mb-3">
                <label class="flex items-center gap-2"><span class="text-slate-400">총 투자자산</span><input id="pf-assets" type="number" step="1000000" min="0" value="${target.assets || ''}" placeholder="예: 100000000" class="w-36 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right font-mono">원</label>
                <label class="flex items-center gap-2"><span class="text-slate-400">목표 금 비중</span><input id="pf-pct" type="number" step="1" min="0" max="100" value="${target.pct}" class="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-right font-mono">%</label>
                <span class="text-slate-300">${weight === null ? '총 투자자산을 넣으면 현재 비중을 계산합니다.' : `현재 비중 <strong class="text-amber-300">${fmt(weight, 1)}%</strong> · 목표까지 ${gap >= 0 ? '추가' : '초과'} <strong class="text-amber-300">${fmt(Math.abs(gap))}원</strong>`}</span>
            </div>
            ${trades.length ? `<details class="text-[11px] text-slate-400"><summary>매매 기록 (${trades.length}건)</summary><div class="mt-2 overflow-x-auto"><table class="w-full text-xs text-slate-300 min-w-[560px]"><tbody>${tradeRows}</tbody></table></div></details>` : ''}
        </div>`;
    }

    function render(market) {
        const box = document.getElementById('view-domestic');
        if (!box) return;
        box.innerHTML = `<div class="space-y-6">
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">${sectionKrx(market)}${sectionDecomp(market)}</div>
            ${sectionCalc()}
            ${sectionPortfolio(market)}
        </div>`;
        drawCharts();
        bindCalc();
        bindPortfolio(market);
    }

    function drawCharts() {
        Object.keys(GoldCharts.instances).forEach(k => { if (k.startsWith('dom-')) { GoldCharts.instances[k].destroy(); delete GoldCharts.instances[k]; } });
        const lastYear = (s) => {
            if (!s.dates.length) return s;
            const start = GoldStore.util.addDays(s.dates[s.dates.length - 1], -365);
            const i = s.dates.findIndex(d => d >= start);
            return { dates: s.dates.slice(i), values: s.values.slice(i) };
        };
        const kp = lastYear(GoldStore.derived('kimchi_premium'));
        if (kp.dates.length && document.getElementById('dom-kimchi')) {
            const spec = { series: [{ label: '김치 프리미엄', s: kp, color: GoldCharts.C.blue }], format: (v) => `${(+v).toFixed(2)}%`, refs: [{ value: 0, strong: true }, { value: 3, label: '+3%' }] };
            GoldCharts.line('dom-kimchi', spec);
            document.getElementById('dom-kimchi-table').innerHTML = GoldCharts.tableHtml(spec);
        }
        const usd = lastYear(GoldStore.column('daily', 'gold')), krw = lastYear(GoldStore.derived('gold_krw'));
        if (usd.dates.length && krw.dates.length) {
            const idx = (s) => ({ dates: s.dates, values: s.values.map(v => v / s.values[0] * 100) });
            const spec = { series: [{ label: '국제 금 (달러 기준)', s: idx(usd), color: GoldCharts.C.blue }, { label: '원화 금값', s: idx(krw), color: GoldCharts.C.orange }], format: (v) => (+v).toFixed(1), refs: [{ value: 100, strong: true }] };
            GoldCharts.line('dom-index', spec);
            document.getElementById('dom-index-table').innerHTML = GoldCharts.tableHtml(spec);
        }
    }

    // 각 섹션은 자기 DOM 만 다시 그리고 자기 이벤트만 다시 붙인다 (중복 바인딩 방지)
    function rerenderCalc() {
        document.getElementById('dom-calc').outerHTML = sectionCalc();
        bindCalc();
    }

    function bindCalc() {
        const calcBox = document.getElementById('dom-calc');
        ['calc-amount', 'calc-ret', 'calc-years'].forEach(id => document.getElementById(id).addEventListener('change', (ev) => {
            const key = { 'calc-amount': 'amount', 'calc-ret': 'ret', 'calc-years': 'years' }[id];
            const v = parseFloat(ev.target.value);
            if (Number.isFinite(v)) { calc[key] = v; rerenderCalc(); }
        }));
        calcBox.querySelectorAll('[data-veh]').forEach(inp => inp.addEventListener('change', (ev) => {
            const saved = load(COST_KEY, {});
            const v = parseFloat(ev.target.value);
            if (!Number.isFinite(v) || v < 0) return;
            (saved[ev.target.dataset.veh] = saved[ev.target.dataset.veh] || {})[ev.target.dataset.field] = v;
            save(COST_KEY, saved); rerenderCalc();
        }));
        document.getElementById('calc-reset').addEventListener('click', () => { localStorage.removeItem(COST_KEY); rerenderCalc(); });
    }

    function bindPortfolio(market) {
        const pf = document.getElementById('dom-portfolio');
        const rerenderPf = () => { pf.outerHTML = sectionPortfolio(market); bindPortfolio(market); };
        const form = document.getElementById('pf-form');
        form.date.addEventListener('change', () => { const p = priceOn(form.date.value); if (p) form.price.value = p; });
        form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            const t = {
                id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                date: form.date.value, vehicle: form.vehicle.value, side: form.side.value,
                grams: parseFloat(form.grams.value), price: parseFloat(form.price.value), fee: parseFloat(form.fee.value) || 0
            };
            if (!t.date || !(t.grams > 0) || !(t.price > 0)) return;
            const next = [...load(PF_KEY, []), t];
            const check = positions(next);
            if (check.errors.length) { alert(check.errors.join('\n')); return; }
            save(PF_KEY, next); rerenderPf();
        });
        pf.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
            if (!confirm('이 기록을 삭제할까요?')) return;
            save(PF_KEY, load(PF_KEY, []).filter(t => t.id !== b.dataset.del)); rerenderPf();
        }));
        ['pf-assets', 'pf-pct'].forEach(id => document.getElementById(id).addEventListener('change', () => {
            save(TARGET_KEY, { assets: parseFloat(document.getElementById('pf-assets').value) || 0, pct: parseFloat(document.getElementById('pf-pct').value) || 0 });
            rerenderPf();
        }));
        document.getElementById('pf-export').addEventListener('click', () => {
            const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), trades: load(PF_KEY, []), target: load(TARGET_KEY, {}), costs: load(COST_KEY, {}) }, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob); a.download = `gold-matrix-portfolio-${GoldStore.util.todayIso()}.json`; a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        });
        document.getElementById('pf-import').addEventListener('change', async (ev) => {
            const file = ev.target.files[0]; if (!file) return;
            try {
                const data = JSON.parse(await file.text());
                const trades = (data.trades || []).filter(t => t && t.date && t.vehicle && (t.side === 'buy' || t.side === 'sell') && t.grams > 0 && t.price > 0);
                if (!confirm(`매매 기록 ${trades.length}건으로 현재 기록을 바꿀까요?`)) return;
                save(PF_KEY, trades);
                if (data.target) save(TARGET_KEY, data.target);
                if (data.costs) save(COST_KEY, data.costs);
                rerenderPf(); rerenderCalc();
            } catch (err) { alert('JSON 파일을 읽지 못했습니다: ' + err.message); }
        });
    }

    return { VEHICLES, netResult, positions, render, priceOn };
})();

if (typeof window !== 'undefined') window.GoldDomestic = GoldDomestic;
if (typeof module !== 'undefined' && module.exports) module.exports = GoldDomestic;
