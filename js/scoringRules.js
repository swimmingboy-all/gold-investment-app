/**
 * scoringRules.js — 채점 기준의 단일 출처 (사람이 관리하는 파일)
 *
 * 규칙 형식
 *   level  : 현재 값 자체를 구간에 넣어 채점
 *   change : 현재 값과 N일 전 값의 차이(abs: 단위 그대로 / pct: %)를 구간에 넣어 채점
 *            basis: 'prev' 이면 히스토리 대신 수동 입력의 직전 값과 비교
 *   none   : 표시 전용 (점수에 넣지 않음)
 *
 * cuts 는 오름차순 경계값, scores 는 cuts.length + 1 개.
 *   metric < cuts[0]            → scores[0]
 *   cuts[i-1] ≤ metric < cuts[i] → scores[i]
 *   metric ≥ cuts[마지막]        → scores[마지막]
 * 모든 채점 규칙은 −2(강한 부담)와 +2(강한 호재)를 모두 포함해야 합니다 (tests/scoring.spec.js 가 검사).
 */

const LOW_GOOD = [2, 1, 0, -1, -2];   // 값이 낮을수록 금에 우호적
const HIGH_GOOD = [-2, -1, 0, 1, 2];  // 값이 높을수록 금에 우호적

const GOLD_RULES = {
    rules: {
        // 1. 실질 금리
        us10y_tips:        { type: 'level', cuts: [1.5, 2.0, 2.3, 2.6], scores: LOW_GOOD },
        us10y_nominal:     { type: 'change', days: 91, mode: 'abs', cuts: [-0.5, -0.2, 0.2, 0.5], scores: LOW_GOOD },
        bei_10y:           { type: 'level', cuts: [1.8, 2.0, 2.3, 2.5], scores: HIGH_GOOD },
        fed_funds_rate:    { type: 'change', days: 182, mode: 'abs', cuts: [-0.5, -0.2, 0.2, 0.5], scores: LOW_GOOD },

        // 2. 달러
        dxy:               { type: 'level', cuts: [101, 103.5, 105, 107], scores: LOW_GOOD },
        dxy_3m:            { type: 'change', days: 91, mode: 'pct', cuts: [-3, -1, 1, 3], scores: LOW_GOOD },
        usdkrw:            { type: 'none' },

        // 3. 인플레이션
        cpi:               { type: 'level', cuts: [1.5, 2.2, 2.8, 3.5], scores: HIGH_GOOD },
        core_pce:          { type: 'level', cuts: [1.5, 2.0, 2.6, 3.2], scores: HIGH_GOOD },
        ppi:               { type: 'level', cuts: [-2, 0, 2, 4], scores: HIGH_GOOD },

        // 4. 경기 · 고용 · 금리차
        unemployment:      { type: 'change', days: 365, mode: 'abs', cuts: [-0.5, -0.2, 0.2, 0.5], scores: HIGH_GOOD },
        nfp_3m:            { type: 'level', cuts: [0, 100, 200, 300], scores: LOW_GOOD },
        yield_curve_10y2y: { type: 'change', days: 182, mode: 'abs', cuts: [-0.5, -0.2, 0.2, 0.5], scores: HIGH_GOOD },
        yield_curve_10y3m: { type: 'level', cuts: [-0.5, 0, 1.0, 2.0], scores: LOW_GOOD },
        ism_manufacturing: { type: 'level', cuts: [45, 48, 52, 55], scores: LOW_GOOD },
        ism_services:      { type: 'level', cuts: [48, 50, 54, 57], scores: LOW_GOOD },

        // 5. 위험 · 심리
        vix:               { type: 'level', cuts: [12, 15, 22, 30], scores: HIGH_GOOD },
        geopolitical_risk: { type: 'level', cuts: [80, 100, 140, 180], scores: HIGH_GOOD },
        gold_equity_corr:  { type: 'none' },

        // 6. 수급
        central_bank_net_buys: { type: 'level', cuts: [100, 150, 200, 250], scores: HIGH_GOOD },
        etf_holdings:      { type: 'change', days: 91, mode: 'pct', cuts: [-3, -1, 1, 3], scores: HIGH_GOOD },
        comex_cot:         { type: 'level', cuts: [150000, 200000, 250000, 300000], scores: LOW_GOOD },
        china_demand:      { type: 'level', cuts: [60, 90, 120, 150], scores: HIGH_GOOD },
        india_premium:     { type: 'level', cuts: [-15, -5, 0, 5], scores: HIGH_GOOD },
        us_mint_eagles:    { type: 'level', cuts: [15000, 30000, 50000, 80000], scores: HIGH_GOOD },
        lbma_vaults:       { type: 'change', basis: 'prev', mode: 'pct', cuts: [-2, -0.5, 0.5, 2], scores: LOW_GOOD },

        // 7. 상대 가치
        gold_silver_ratio: { type: 'level', cuts: [60, 70, 80, 90], scores: LOW_GOOD },
        gold_copper_ratio: { type: 'change', days: 91, mode: 'pct', cuts: [-8, -3, 3, 8], scores: HIGH_GOOD },
        gold_sp500_ratio:  { type: 'level', cuts: [0.3, 0.45, 0.6, 0.8], scores: LOW_GOOD },
        gold_m2_ratio:     { type: 'level', cuts: [80, 120, 170, 220], scores: LOW_GOOD }
    },

    // 데이터가 이 일수보다 오래되면 '오래됨'으로 표시하고 점수에서 뺍니다 (발표 주기의 약 2배).
    staleDays: { daily: 7, weekly: 21, monthly: 100, quarterly: 200 },

    scoreWords: { '2': '강한 호재', '1': '호재', '0': '중립', '-1': '부담', '-2': '강한 부담' },

    // 카테고리 가중치 (%). 0이면 표시만 하고 종합 점수에는 넣지 않습니다.
    presets: {
        balanced: {
            name: '균형형 (기본)',
            description: '실질금리·달러·수급을 중심으로 인플레이션·경기·위험을 고르게 반영합니다.',
            weights: { realRate: 30, dollar: 20, inflation: 10, macroLabor: 10, riskSentiment: 10, supplyDemand: 20, relativeValuation: 0 }
        },
        realRateFocused: {
            name: '실질금리 집중형',
            description: '전통적으로 가장 강한 결정 요인인 실질금리와 통화정책에 비중을 크게 둡니다.',
            weights: { realRate: 45, dollar: 20, inflation: 10, macroLabor: 5, riskSentiment: 10, supplyDemand: 10, relativeValuation: 0 }
        },
        structuralSupply: {
            name: '수급 중심형',
            description: '중앙은행 매입·ETF 흐름·실물 수요 같은 금 시장 고유 수급을 가장 중시합니다.',
            weights: { realRate: 20, dollar: 15, inflation: 5, macroLabor: 10, riskSentiment: 10, supplyDemand: 40, relativeValuation: 0 }
        },
        crisisHedge: {
            name: '위기 방어형',
            description: '경기 둔화와 금융·지정학 위험이 커질 때의 안전자산 수요를 중시합니다.',
            weights: { realRate: 20, dollar: 15, inflation: 5, macroLabor: 20, riskSentiment: 25, supplyDemand: 15, relativeValuation: 0 }
        }
    },

    // 종합 점수(−100 ~ +100) → 시그널 등급
    signalBands: [
        { min: 60, type: 'STRONG_BUY', label: '강한 우호 (Strong Buy)', allocation: '15% ~ 25%' },
        { min: 20, type: 'BUY', label: '우호 (Buy)', allocation: '10% ~ 15%' },
        { min: -19, type: 'HOLD', label: '중립 (Hold)', allocation: '5% ~ 10%' },
        { min: -59, type: 'SELL', label: '비우호 (Reduce)', allocation: '0% ~ 5%' },
        { min: -Infinity, type: 'STRONG_SELL', label: '강한 비우호 (Strong Sell)', allocation: '0% ~ 5%' }
    ]
};

if (typeof window !== 'undefined') window.GOLD_RULES = GOLD_RULES;
if (typeof module !== 'undefined' && module.exports) module.exports = GOLD_RULES;
