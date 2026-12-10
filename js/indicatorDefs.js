/**
 * indicatorDefs.js — 지표 정의 (사람이 관리하는 파일)
 *
 * 값은 여기 없습니다. 값은 data/history.js(봇 생성)와 data/manual_inputs.js(수동 입력)에서,
 * 채점 기준은 js/scoringRules.js에서 옵니다. 이 파일은 "무엇을, 어디서, 어떻게 보여줄지"만 정의합니다.
 *
 * input 형식
 *   { table: 'daily'|'weekly'|'monthly', col: '<열 이름>' }  history.js의 시계열
 *   { derive: '<파생 이름>' }                                 dataStore.js의 DERIVE에서 계산
 *   { manual: true }                                          data/manual_inputs.js
 * display: 'value'(기본, 현재 수준 표시) | 'metric'(채점 기준값 = 변화량 자체를 표시)
 */

const GOLD_DEFS = {
    categories: [
        {
            id: 'realRate',
            name: '1. 실질 금리',
            short: '실질 금리',
            description: '금은 이자가 없는 자산이라 실질금리(명목금리 − 기대인플레이션)가 낮을수록 보유 기회비용이 줄어듭니다.',
            coreLogic: '10년 TIPS 실질금리와 금 가격은 장기적으로 뚜렷한 역의 관계를 보여 왔습니다. 다만 2022년 이후 중앙은행 매입으로 이 관계가 약해진 구간도 있습니다.',
            headline: 'us10y_tips',
            chart: 'realRate',
            indicators: [
                {
                    id: 'us10y_tips', name: '미국 10년물 TIPS 금리 (실질금리)',
                    code: '미 재무부 실질금리 곡선 10Y (FRED DFII10과 동일 계열)',
                    sourceUrl: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_real_yield_curve',
                    input: { table: 'daily', col: 'us10y_tips' }, unit: '%', decimals: 2, freq: 'daily',
                    goldCorrelation: '역상관 — 낮을수록 금에 우호적',
                    about: '물가연동국채 금리로 측정한 실질금리입니다. 금을 들고 있을 때 포기하는 실질 수익을 뜻합니다.'
                },
                {
                    id: 'us10y_nominal', name: '미국 10년물 국채 금리 (3개월 변화)',
                    code: '미 재무부 명목금리 곡선 10Y',
                    sourceUrl: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve',
                    input: { table: 'daily', col: 'us10y_nominal' }, unit: '%', decimals: 2, freq: 'daily',
                    goldCorrelation: '하락 추세일수록 금에 우호적',
                    about: '수준보다 방향을 봅니다. 장기금리가 3개월간 내려가면 채권 대비 금의 기회비용이 줄어듭니다.'
                },
                {
                    id: 'bei_10y', name: '10년 기대인플레이션 (BEI)',
                    code: '10Y 명목 − 10Y TIPS (미 재무부 데이터로 계산)',
                    sourceUrl: 'https://fred.stlouisfed.org/series/T10YIE',
                    input: { derive: 'bei_10y' }, unit: '%', decimals: 2, freq: 'daily',
                    goldCorrelation: '높을수록 금에 우호적',
                    about: '시장이 예상하는 향후 10년 평균 물가상승률입니다. 높을수록 화폐가치 방어 수요가 커집니다.'
                },
                {
                    id: 'fed_funds_rate', name: '연준 기준금리 (6개월 변화)',
                    code: 'FEDFUNDS (FRED, 월평균 실효금리)',
                    sourceUrl: 'https://fred.stlouisfed.org/series/FEDFUNDS',
                    input: { table: 'monthly', col: 'fed_funds' }, unit: '%', decimals: 2, freq: 'monthly',
                    goldCorrelation: '인하 사이클에서 금에 우호적',
                    about: '수준보다 방향을 봅니다. 최근 6개월간 인하가 진행되면 유동성 확대 기대가 금을 지지합니다.'
                }
            ]
        },
        {
            id: 'dollar',
            name: '2. 달러',
            short: '달러',
            description: '국제 금은 달러로 거래되므로 달러가 약해지면 비달러권의 구매력이 커져 금 수요가 늘어납니다.',
            coreLogic: '달러 인덱스의 수준과 3개월 추세를 함께 봅니다. 원/달러 환율은 원화 금값에만 영향을 주므로 점수에서 빼고 따로 보여줍니다.',
            headline: 'dxy',
            chart: 'dollar',
            indicators: [
                {
                    id: 'dxy', name: 'ICE 달러 인덱스 (DXY)',
                    code: 'DX-Y.NYB (Yahoo Finance)',
                    sourceUrl: 'https://finance.yahoo.com/quote/DX-Y.NYB',
                    input: { table: 'daily', col: 'dxy' }, unit: 'pt', decimals: 2, freq: 'daily',
                    goldCorrelation: '역상관 — 낮을수록 금에 우호적',
                    about: '유로·엔·파운드 등 6개 통화 대비 달러 가치입니다.'
                },
                {
                    id: 'dxy_3m', name: '달러 인덱스 3개월 변화율',
                    code: 'DX-Y.NYB 3개월 변화 (자동 계산)',
                    sourceUrl: 'https://finance.yahoo.com/quote/DX-Y.NYB',
                    input: { table: 'daily', col: 'dxy' }, display: 'metric', unit: '%', decimals: 1, freq: 'daily',
                    goldCorrelation: '하락 추세일수록 금에 우호적',
                    about: '달러의 방향입니다. 수준이 높아도 빠르게 약해지는 중이면 금에는 순풍입니다.'
                },
                {
                    id: 'usdkrw', name: '원/달러 환율 (점수 미반영)',
                    code: 'KRW=X (Yahoo Finance)',
                    sourceUrl: 'https://finance.yahoo.com/quote/KRW=X',
                    input: { table: 'daily', col: 'usdkrw' }, unit: '원', decimals: 1, freq: 'daily',
                    goldCorrelation: '원화 금값에 직접 영향 (국제 금 전망과는 무관)',
                    about: '환율이 오르면 원화로 환산한 금값도 오릅니다. 다만 신규 매수자에게 고환율은 비싸게 사는 것이므로 금 전망 점수에는 넣지 않습니다.'
                }
            ]
        },
        {
            id: 'inflation',
            name: '3. 인플레이션',
            short: '인플레이션',
            description: '물가가 높게 유지되면 화폐 구매력이 떨어져 실물자산인 금의 가치 보존 수요가 커집니다.',
            coreLogic: '소비자물가(CPI), 연준이 가장 중시하는 근원 PCE, 선행 성격의 생산자물가(PPI)를 전년 대비로 봅니다.',
            headline: 'cpi',
            chart: 'inflation',
            indicators: [
                {
                    id: 'cpi', name: '미국 소비자물가 (CPI, 전년 대비)',
                    code: 'CPIAUCSL (FRED) → YoY 계산',
                    sourceUrl: 'https://fred.stlouisfed.org/series/CPIAUCSL',
                    input: { table: 'monthly', col: 'cpi_yoy' }, unit: '%', decimals: 1, freq: 'monthly',
                    goldCorrelation: '높을수록 금에 우호적',
                    about: '소비자가 체감하는 물가 상승률입니다.'
                },
                {
                    id: 'core_pce', name: '근원 PCE 물가 (전년 대비)',
                    code: 'PCEPILFE (FRED) → YoY 계산',
                    sourceUrl: 'https://fred.stlouisfed.org/series/PCEPILFE',
                    input: { table: 'monthly', col: 'core_pce_yoy' }, unit: '%', decimals: 1, freq: 'monthly',
                    goldCorrelation: '목표(2%)를 웃돌수록 금에 우호적',
                    about: '식품·에너지를 뺀 개인소비지출 물가로, 연준의 공식 목표 지표입니다.'
                },
                {
                    id: 'ppi', name: '생산자물가 (PPI, 전년 대비)',
                    code: 'PPIACO (FRED) → YoY 계산',
                    sourceUrl: 'https://fred.stlouisfed.org/series/PPIACO',
                    input: { table: 'monthly', col: 'ppi_yoy' }, unit: '%', decimals: 1, freq: 'monthly',
                    goldCorrelation: '높을수록 금에 우호적 (선행)',
                    about: '도매 단계 물가로, 시차를 두고 소비자물가에 전가됩니다.'
                }
            ]
        },
        {
            id: 'macroLabor',
            name: '4. 경기 · 고용 · 금리차',
            short: '경기 & 고용',
            description: '고용이 식고 경기가 둔화하면 금리 인하 압력과 안전자산 선호가 함께 커집니다.',
            coreLogic: '실업률의 1년 변화, 고용 증가 속도, 장단기 금리차, ISM 경기지수로 경기 국면을 판단합니다.',
            headline: 'unemployment',
            chart: 'macroLabor',
            indicators: [
                {
                    id: 'unemployment', name: '실업률 (1년 변화)',
                    code: 'UNRATE (FRED)',
                    sourceUrl: 'https://fred.stlouisfed.org/series/UNRATE',
                    input: { table: 'monthly', col: 'unrate' }, unit: '%', decimals: 1, freq: 'monthly',
                    goldCorrelation: '상승할수록 금에 우호적',
                    about: '실업률이 1년 새 크게 오르면 경기 둔화와 금리 인하가 가까워졌다는 신호입니다.'
                },
                {
                    id: 'nfp_3m', name: '비농업 고용 증가 (3개월 평균)',
                    code: 'PAYEMS (FRED) 월간 증감의 3개월 평균',
                    sourceUrl: 'https://fred.stlouisfed.org/series/PAYEMS',
                    input: { derive: 'nfp_3m' }, unit: '천 명/월', decimals: 0, freq: 'monthly',
                    goldCorrelation: '둔화할수록 금에 우호적',
                    about: '한 달 수치의 잡음을 줄이려고 3개월 평균을 씁니다.'
                },
                {
                    id: 'yield_curve_10y2y', name: '장단기 금리차 10Y−2Y (6개월 변화)',
                    code: '미 재무부 10Y − 2Y',
                    sourceUrl: 'https://fred.stlouisfed.org/series/T10Y2Y',
                    input: { derive: 'spread_10y2y' }, unit: '%p', decimals: 2, freq: 'daily',
                    goldCorrelation: '가팔라질수록(스티프닝) 금에 우호적',
                    about: '단기금리가 먼저 내려가며 곡선이 가팔라지는 것은 보통 금리 인하 국면의 특징입니다.'
                },
                {
                    id: 'yield_curve_10y3m', name: '장단기 금리차 10Y−3M',
                    code: '미 재무부 10Y − 3M',
                    sourceUrl: 'https://fred.stlouisfed.org/series/T10Y3M',
                    input: { derive: 'spread_10y3m' }, unit: '%p', decimals: 2, freq: 'daily',
                    goldCorrelation: '역전·평탄할수록 금에 우호적',
                    about: '뉴욕 연준이 경기침체 확률 모델에 쓰는 금리차입니다. 역전되면 침체 위험 신호로 봅니다.'
                },
                {
                    id: 'ism_manufacturing', name: 'ISM 제조업 PMI',
                    code: 'ISM Manufacturing (수동 입력)',
                    sourceUrl: 'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/',
                    input: { manual: true }, unit: 'pt', decimals: 1, freq: 'monthly',
                    goldCorrelation: '위축(50 미만)일수록 금에 우호적',
                    about: '50을 기준으로 제조업 확장과 위축을 가르는 설문 지수입니다.'
                },
                {
                    id: 'ism_services', name: 'ISM 서비스업 PMI',
                    code: 'ISM Services (수동 입력)',
                    sourceUrl: 'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/',
                    input: { manual: true }, unit: 'pt', decimals: 1, freq: 'monthly',
                    goldCorrelation: '둔화할수록 금에 우호적',
                    about: '미국 경제의 대부분을 차지하는 서비스업 경기 설문 지수입니다.'
                }
            ]
        },
        {
            id: 'riskSentiment',
            name: '5. 위험 · 심리',
            short: '위험 & 심리',
            description: '금융 불안이나 지정학 위기가 커지면 자금이 안전자산인 금으로 몰립니다.',
            coreLogic: '주식시장 공포지수(VIX)와 지정학 리스크 지수(GPR)로 위험 선호 변화를 봅니다.',
            headline: 'vix',
            chart: 'riskSentiment',
            indicators: [
                {
                    id: 'vix', name: 'CBOE VIX (공포지수)',
                    code: '^VIX (Yahoo Finance)',
                    sourceUrl: 'https://finance.yahoo.com/quote/%5EVIX',
                    input: { table: 'daily', col: 'vix' }, unit: 'pt', decimals: 1, freq: 'daily',
                    goldCorrelation: '높을수록 금에 우호적',
                    about: 'S&P500 옵션에 반영된 향후 30일 기대 변동성입니다.'
                },
                {
                    id: 'geopolitical_risk', name: '지정학 리스크 지수 (GPR)',
                    code: 'Caldara & Iacoviello GPR (수동 입력)',
                    sourceUrl: 'https://www.matteoiacoviello.com/gpr.htm',
                    input: { manual: true }, unit: 'pt', decimals: 0, freq: 'monthly',
                    goldCorrelation: '높을수록 금에 우호적',
                    about: '주요 신문의 전쟁·테러·군사 긴장 관련 기사 빈도로 만든 지수입니다(1985~2019 평균 = 100).'
                },
                {
                    id: 'gold_equity_corr', name: '금·주식 상관계수 (점수 미반영)',
                    code: '금 선물 vs S&P500 일간 수익률, 63거래일 (자동 계산)',
                    sourceUrl: 'https://finance.yahoo.com/quote/GC=F',
                    input: { derive: 'gold_equity_corr' }, unit: '', decimals: 2, freq: 'daily',
                    goldCorrelation: '낮을수록 분산투자 효과가 큼',
                    about: '최근 3개월 동안 금과 주식이 얼마나 같이 움직였는지입니다. 매매 신호가 아니라 포트폴리오 분산 효과를 가늠하는 참고 지표입니다.'
                }
            ]
        },
        {
            id: 'supplyDemand',
            name: '6. 수급',
            short: '수급',
            description: '중앙은행 매입, ETF 자금 흐름, 아시아 실물 수요, 선물 포지션이 금 시장 고유의 수급을 만듭니다.',
            coreLogic: '자동 수집되는 ETF 보유량과 선물 포지션에, 공식 API가 없는 중앙은행·실물 수요 지표를 수동 입력으로 더합니다.',
            headline: 'central_bank_net_buys',
            chart: 'supplyDemand',
            indicators: [
                {
                    id: 'central_bank_net_buys', name: '중앙은행 금 순매입 (분기)',
                    code: 'WGC Gold Demand Trends (수동 입력)',
                    sourceUrl: 'https://www.gold.org/goldhub/data/gold-demand-statistics',
                    input: { manual: true }, unit: '톤/분기', decimals: 0, freq: 'quarterly',
                    goldCorrelation: '많을수록 금에 우호적',
                    about: '각국 중앙은행의 외환보유액 다변화 매입입니다. 가격에 덜 민감한 구조적 수요입니다.'
                },
                {
                    id: 'etf_holdings', name: '금 ETF 보유량 (GLD+IAU, 3개월 변화)',
                    code: 'GLD·IAU 순자산 ÷ 금 가격 (Yahoo Finance, 자동 계산)',
                    sourceUrl: 'https://finance.yahoo.com/quote/GLD',
                    input: { table: 'daily', col: 'etf_tons' }, unit: '톤', decimals: 0, freq: 'daily',
                    goldCorrelation: '유입(증가)일수록 금에 우호적',
                    about: '서구 투자자 자금 흐름의 대리 지표입니다. 순자산을 금 가격으로 나눈 추정 톤수라 실제 보유량과 약간 다를 수 있습니다.'
                },
                {
                    id: 'comex_cot', name: 'COMEX 금 선물 투기적 순매수',
                    code: 'CFTC COT Legacy Futures-Only 088691 (공식 API)',
                    sourceUrl: 'https://publicreporting.cftc.gov/stories/s/r4w3-av2u',
                    input: { table: 'weekly', col: 'cot_net' }, unit: '계약', decimals: 0, freq: 'weekly',
                    goldCorrelation: '역발상 — 과도하게 쌓이면 조정 위험',
                    about: '헤지펀드 등 비상업 참가자의 순매수 포지션입니다. 이미 많이 사 둔 상태라면 추가 매수 여력이 적다고 봅니다.'
                },
                {
                    id: 'china_demand', name: '중국 실물 수요 (SGE 인출량)',
                    code: 'SGE / WGC China (수동 입력)',
                    sourceUrl: 'https://www.gold.org/goldhub/research/china-gold-market-update',
                    input: { manual: true }, unit: '톤/월', decimals: 0, freq: 'monthly',
                    goldCorrelation: '많을수록 금에 우호적',
                    about: '상하이금거래소에서 실물로 인출된 양으로, 중국 도매 수요의 대리 지표입니다.'
                },
                {
                    id: 'india_premium', name: '인도 현지 프리미엄/할인',
                    code: 'WGC India (수동 입력)',
                    sourceUrl: 'https://www.gold.org/goldhub/research/india-gold-market-update',
                    input: { manual: true }, unit: '$/oz', decimals: 1, freq: 'monthly',
                    goldCorrelation: '프리미엄일수록 금에 우호적',
                    about: '인도 현지 가격이 국제가보다 비싸면(+) 실수요가 강하고, 할인(−)이면 약하다는 뜻입니다.'
                },
                {
                    id: 'us_mint_eagles', name: '미국 조폐국 금화 판매량',
                    code: 'US Mint American Eagle (수동 입력)',
                    sourceUrl: 'https://catalog.usmint.gov/coin-program-sales-figures.html',
                    input: { manual: true }, unit: '온스/월', decimals: 0, freq: 'monthly',
                    goldCorrelation: '많을수록 금에 우호적',
                    about: '미국 개인 투자자의 실물 금 수요를 보여줍니다.'
                },
                {
                    id: 'lbma_vaults', name: 'LBMA 런던 금고 보관량 (변화)',
                    code: 'LBMA Vault Holdings (수동 입력)',
                    sourceUrl: 'https://www.lbma.org.uk/prices-and-data/london-vault-data',
                    input: { manual: true }, unit: '톤', decimals: 0, freq: 'monthly',
                    goldCorrelation: '감소(유출)일수록 금에 우호적',
                    about: '런던 금고에서 금이 빠져나가면 실물 수급이 빡빡해졌다는 신호로 봅니다.'
                }
            ]
        },
        {
            id: 'relativeValuation',
            name: '7. 상대 가치',
            short: '상대 가치',
            description: '금이 다른 자산이나 통화량에 비해 비싼지 싼지를 봅니다.',
            coreLogic: '은·주식·통화량 대비 금의 상대가격과, 경기 둔화 신호인 금/구리 비율의 추세를 봅니다. 모든 프리셋에서 가중치 0인 참고 축입니다.',
            headline: 'gold_silver_ratio',
            chart: 'relativeValuation',
            indicators: [
                {
                    id: 'gold_silver_ratio', name: '금/은 비율',
                    code: 'GC=F ÷ SI=F (자동 계산)',
                    sourceUrl: 'https://finance.yahoo.com/quote/SI=F',
                    input: { derive: 'gold_silver_ratio' }, unit: '배', decimals: 1, freq: 'daily',
                    goldCorrelation: '높을수록 은 대비 금이 비쌈',
                    about: '금 1온스로 살 수 있는 은의 온스 수입니다.'
                },
                {
                    id: 'gold_copper_ratio', name: '금/구리 비율 (3개월 변화)',
                    code: 'GC=F ÷ HG=F (자동 계산)',
                    sourceUrl: 'https://finance.yahoo.com/quote/HG=F',
                    input: { derive: 'gold_copper_ratio' }, unit: '배', decimals: 0, freq: 'daily',
                    goldCorrelation: '상승 추세일수록 경기 둔화 · 금 강세',
                    about: '경기에 민감한 구리 대비 금의 가격입니다. 오르면 시장이 경기 둔화를 반영하고 있다는 뜻입니다.'
                },
                {
                    id: 'gold_sp500_ratio', name: '금 / S&P500 비율',
                    code: 'GC=F ÷ ^GSPC (자동 계산)',
                    sourceUrl: 'https://finance.yahoo.com/quote/%5EGSPC',
                    input: { derive: 'gold_sp500_ratio' }, unit: '배', decimals: 3, freq: 'daily',
                    goldCorrelation: '높을수록 주식 대비 금이 비쌈',
                    about: '1980년 고점(약 6배)이나 2011년 고점(약 1.4배)과 비교해 현재 위치를 봅니다.'
                },
                {
                    id: 'gold_m2_ratio', name: '금 / 미국 M2 통화량',
                    code: 'GC=F ÷ M2SL(조 달러) (자동 계산)',
                    sourceUrl: 'https://fred.stlouisfed.org/series/M2SL',
                    input: { derive: 'gold_m2_ratio' }, unit: '$ / M2 1조$', decimals: 0, freq: 'daily',
                    goldCorrelation: '높을수록 통화량 대비 금이 비쌈',
                    about: '풀린 돈의 양에 비해 금값이 얼마나 올랐는지입니다.'
                }
            ]
        }
    ],

    // 연준 공식 일정 (federalreserve.gov, 2026-12-09 갱신 페이지 및 2026-11-12 2027년 개정 발표 기준)
    // 결정일 = 회의 둘째 날. 2027-10-27은 전략 논의 회의로 금리 결정 없음 → 제외.
    fomcDecisionDates: [
        '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17',
        '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09',
        '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09',
        '2027-07-28', '2027-09-15', '2027-11-17', '2028-01-26'
    ],
    // WGC Gold Demand Trends 분기 보고서 (대략적인 발표 시기 — 확정일은 WGC 사이트 확인)
    wgcReportDates: ['2027-01-28', '2027-04-29', '2027-07-29', '2027-10-28'],

    dataSources: [
        { name: '미 재무부 금리 곡선', url: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates', target: '10Y TIPS 실질금리, 10Y·2Y·3M 국채 (일별 자동)' },
        { name: 'FRED (세인트루이스 연준)', url: 'https://fred.stlouisfed.org', target: '연준 금리, CPI, 근원 PCE, PPI, 실업률, 고용, M2 (월별 자동)' },
        { name: 'CFTC COT 공개 API', url: 'https://publicreporting.cftc.gov', target: 'COMEX 금 선물 투기적 순포지션 (주간 자동)' },
        { name: 'Yahoo Finance', url: 'https://finance.yahoo.com', target: '금·은·구리 선물, S&P500, DXY, VIX, USD/KRW, 금 ETF (일별 자동)' },
        { name: 'World Gold Council', url: 'https://www.gold.org/goldhub', target: '중앙은행 매입, 중국·인도 수요 (분기·월별 수동 입력)' },
        { name: 'KRX 금시장', url: 'https://data.krx.co.kr', target: '국내 금 1g 거래가격' }
    ]
};

if (typeof window !== 'undefined') window.GOLD_DEFS = GOLD_DEFS;
if (typeof module !== 'undefined' && module.exports) module.exports = GOLD_DEFS;
