/**
 * indicatorsData.js
 * 금 가격 영향 8대 핵심 지표 데이터 및 메타데이터 정의
 */

const GOLD_DATA = {
    // 현재 금 시세 정보 (2024~2026 트렌드 반영)
    meta: {
        goldUSD: 3789.58, // 온스당 USD
        goldKRW_g: 160534, // g당 원화 가격
        goldKRW_don: 602002, // 돈(3.75g)당 원화 가격
        usdkrw: 1317.6,
        dxy: 104.778,
        us10y: 5.08,
        us10yTips: 2.95,
        updatedAt: "2026-12-07 17:43:07 KST (FRED API + 미 재무부 공식 동기화)",
        // 최근 3개월 / 6개월 / 1년간 최고·최저 금값 및 레인지 통계
        ranges: {
            "3m": {
                        "high": 4479.9,
                        "low": 3425.2,
                        "vsHigh": -15.4,
                        "vsLow": 10.6,
                        "pos": 34.5
            },
            "6m": {
                        "high": 4755.0,
                        "low": 3425.2,
                        "vsHigh": -20.3,
                        "vsLow": 10.6,
                        "pos": 27.4
            },
            "1y": {
                        "high": 5586.2,
                        "low": 3425.2,
                        "vsHigh": -32.2,
                        "vsLow": 10.6,
                        "pos": 16.9
            }
},

        riskSentiment: {
            id: "riskSentiment",
            name: "5. 위험 & 심리 지표",
            importance: "단기 폭발력 및 안전자산 프리미엄 (★★★)",
            defaultWeight: 10, // 10%
            description: "전쟁, 금융위기, 무역분쟁 등 블랙스완이나 시스템 리스크 발생 시 자본은 가장 안전한 최종 피난처인 금으로 쇄도합니다.",
            coreLogic: "금은 주식 및 채권과의 장기 상관관계가 낮아 자산배분 포트폴리오의 독보적인 하방 방어막 역할을 수행합니다.",
            indicators: [
                {
                    id: "vix",
                    name: "CBOE VIX 지수 (월가 공포지수)",
                    code: "VIXCLS (FRED / CBOE)",
                    currentValue: 22.25,
                    unit: "pt",
                    prevValue: 18.2,
                    change: -2.4,
                    trend: "down",
                    impact: "neutral",
                    score: +1,
                    explanation: "현재 VIX는 15~16 수준으로 주식시장의 단기 패닉은 진정된 상태입니다. VIX가 20~25를 돌파하며 금융 불안이 고조될 때 금 수요가 급증합니다.",
                    goldCorrelation: "시장 위기 시 강력한 정(+)의 반응",
                    benchmark: "20 이상 시 위기 고조 매수 신호, 15 미만 평온",
                    autoFetch: true,
                    asOfDate: "2026-12-07",
                    sourceUrl: "https://fred.stlouisfed.org/series/VIXCLS"
                },
                {
                    id: "geopolitical_risk",
                    name: "지정학 리스크 지수 (GPR Index)",
                    code: "Caldara & Iacoviello GPR",
                    currentValue: 168,
                    unit: "pt",
                    prevValue: 155,
                    change: +13,
                    trend: "up",
                    impact: "bullish",
                    score: +2,
                    explanation: "중동 정세 긴장, 우크라이나 종전 협상 및 신냉전 구도, 미·중 기술 무역 분쟁, 각국의 보호무역 강화 등으로 지정학적 프리미엄이 사상 최고 수준을 유지하고 있습니다.",
                    goldCorrelation: "위기 발발 시 급등 후 고공행진",
                    benchmark: "130pt 상회 시 안전자산 프리미엄 지속 유지",
                    autoFetch: false,
                    manualUpdate: true,
                    fetchNote: "연준 연구진 공식 GPR 사이트에서 월 1회 갱신",
                    asOfDate: "2026-10",
                    sourceUrl: "https://www.matteoiacoviello.com/gpr.htm"
                },
                {
                    id: "stock_bond_corr",
                    name: "주식·채권과의 상관관계 및 분산 효과",
                    code: "Portfolio Diversification Metric",
                    currentValue: 0.12,
                    unit: "상관계수",
                    prevValue: 0.08,
                    change: +0.04,
                    trend: "flat",
                    impact: "bullish",
                    score: +1,
                    explanation: "S&P 500과의 장기 상관관계가 0.1 내외로 매우 낮아, 주식 포트폴리오에 10~20% 금을 편입할 경우 샤프지수(위험대비수익률)를 대폭 개선합니다.",
                    goldCorrelation: "비상관 자산으로서 독보적",
                    benchmark: "인플레이션 및 스태그플레이션 시 주식/채권 동반 하락을 유일하게 방어",
                    autoFetch: false,
                    manualUpdate: true,
                    fetchNote: "분기별 3년 롤링 상관계수 모델 산출",
                    asOfDate: "2026-Q3",
                    sourceUrl: "https://www.gold.org"
                }
            ],
            history: {
                labels: ["24.01", "24.04", "24.08", "24.11", "25.04", "25.08", "25.12", "26.04", "26.08", "26.11"],
                vix: [13.5, 18.2, 38.5, 16.5, 17.8, 19.2, 16.0, 21.5, 17.2, 15.8],
                gpr: [135, 158, 142, 162, 175, 180, 165, 172, 160, 168]
            }
        },

        relativeValuation: {
            id: "relativeValuation",
            name: "7. 상대 가치 지표",
            importance: "밸류에이션 및 과열/저평가 판단 (★★★)",
            defaultWeight: 0, // 보조 참고 지표 (종합 점수에 필터 역할)
            description: "금 가격 자체의 절대 레벨뿐만 아니라 은, 구리, 주식, M2 통화량 대비 상대적 고평가/저평가 위치를 측정합니다.",
            coreLogic: "금/은 비율이 80 이상이면 은 대비 금이 상대적 고평가(또는 안전자산 극단적 선호) 상태이며, M2 대비 금 비율은 장기 통화가치 희석에 비하면 여전히 추가 상승 여력이 있음을 보여줍니다.",
            indicators: [
                {
                    id: "gold_silver_ratio",
                    name: "금/은 비율 (Gold-Silver Ratio)",
                    code: "XAU/XAG Ratio (실시간 자동 계산)",
                    currentValue: 82.1,
                    unit: "배",
                    prevValue: 86.2,
                    change: -1.7,
                    trend: "down",
                    impact: "neutral",
                    score: 0,
                    explanation: "금 1온스로 은 몇 온스를 살 수 있는지 나타냅니다. 80 이상은 역사적 상단으로 금이 은 대비 매우 고평가되어 있거나 안전자산 선호가 극에 달해 있음을 뜻합니다.",
                    goldCorrelation: "경기 침체기 상승, 경기 확장기 하락",
                    benchmark: "80 이상: 안전자산 프리미엄 극대화 / 60 이하: 금 저평가",
                    autoFetch: true,
                    asOfDate: "2026-12-07",
                    sourceUrl: "https://api.gold-api.com"
                },
                {
                    id: "gold_copper_ratio",
                    name: "금/구리 비율 (Gold-Copper Ratio)",
                    code: "Gold / Doctor Copper (HG=F 선물)",
                    currentValue: 675.0,
                    unit: "배",
                    prevValue: 610,
                    change: +15,
                    trend: "up",
                    impact: "bullish",
                    score: +1,
                    explanation: "경기 민감재인 구리 대비 안전자산인 금의 상대가격입니다. 이 비율의 상승은 글로벌 제조업 경기 둔화와 안전자산으로의 자금 쏠림을 방증합니다.",
                    goldCorrelation: "경기 둔화기 급등",
                    benchmark: "비율 상승 = 채권 금리 하락 및 금 강세장과 동행",
                    autoFetch: true,
                    asOfDate: "2026-12-07",
                    sourceUrl: "https://finance.yahoo.com/quote/HG=F"
                },
                {
                    id: "gold_sp500_ratio",
                    name: "금 대비 S&P 500 비율 (Gold / S&P 500)",
                    code: "Gold / SPX (^GSPC 자동 계산)",
                    currentValue: 0.5193,
                    unit: "배",
                    prevValue: 0.43,
                    change: +0.02,
                    trend: "up",
                    impact: "neutral",
                    score: 0,
                    explanation: "1980년(1.5배)이나 2011년(0.8배)의 역사적 버블 고점에 비하면 현재 금은 주식시장 대비 여전히 합리적인 가치평가 영역에 머물러 있습니다.",
                    goldCorrelation: "자산 간 자금 로테이션",
                    benchmark: "0.8 이상 버블 경계, 0.5 미만 균형",
                    autoFetch: true,
                    asOfDate: "2026-12-07",
                    sourceUrl: "https://finance.yahoo.com/quote/%5EGSPC"
                },
                {
                    id: "gold_m2_ratio",
                    name: "미국 M2 통화량 대비 금 가격",
                    code: "Gold Price / M2SL (FRED)",
                    currentValue: "161.034",
                    unit: "비율",
                    prevValue: "0.122",
                    change: +0.005,
                    trend: "up",
                    impact: "bullish",
                    score: +1,
                    explanation: "코로나 이후 풀린 막대한 달러 M2 통화 공급량 대비 금 가격은 1980년대나 2011년에 비해 여전히 저평가 상태로, 장기 화폐가치 희석에 비하면 추가 상승 여력이 충분합니다.",
                    goldCorrelation: "장기 비례 관계",
                    benchmark: "통화량 증가 = 금의 장기적 우상향 뒷받침",
                    autoFetch: true,
                    asOfDate: "2026-12-07",
                    sourceUrl: "https://fred.stlouisfed.org/series/M2SL"
                }
            ],
            history: {
                labels: ["2015", "2017", "2019", "2020", "2022", "2024", "2025", "2026"],
                goldSilver: [75, 78, 85, 115, 88, 86, 83, 84.5],
                goldCopper: [450, 420, 500, 680, 520, 580, 610, 625]
            }
        }
    },

    // 8. 실전 팁 및 주요 경제지표 발표 캘린더
    practicalTips: {
        priorities: [
            { rank: 1, name: "실질 금리 (가장 중요)", weight: "30%", desc: "미국 10년물 TIPS 금리의 방향성이 금 시세의 70% 이상을 좌우합니다. TIPS가 꺾일 때가 최고의 매수 기회입니다." },
            { rank: 2, name: "달러 인덱스 (DXY) & 원/달러", weight: "20%", desc: "달러 약세는 금 수요를 끌어올리고, 국내 투자자는 원화 환율 상승 시 이중 레버리지 수익을 얻습니다." },
            { rank: 3, name: "중앙은행 순매입 (WGC)", weight: "20%", desc: "각국 중앙은행은 가격을 따지지 않고 구조적으로 매입하므로 강력한 하방 바닥을 깔아줍니다." },
            { rank: 4, name: "지정학 & 금융불안 심리", weight: "15%", desc: "단기 급등을 유발하는 트리거이지만 평화 무드 시 되돌림이 있을 수 있으니 추격 매수는 주의해야 합니다." },
            { rank: 5, name: "경기침체(금리차) & 인플레", weight: "15%", desc: "장단기 금리차 정상화 이후 침체 국면 진입 시 금은 최고의 헤지 수단으로 작동합니다." }
        ],
        calendar: [
            { name: "미국 FOMC 금리결정 & 기자회견", date: "2026-12-10", impact: "극도로 높음", note: "기준금리 인하 폭 및 점도표 수정 확인", dDay: 16 },
            { name: "미국 11월 비농업 고용보고서 (NFP)", date: "2026-12-05", impact: "매우 높음", note: "고용 둔화 시 금리 인하 기대 확대", dDay: 11 },
            { name: "미국 11월 소비자물가지수 (CPI)", date: "2026-12-11", impact: "매우 높음", note: "인플레 반등 여부 및 실질금리 영향", dDay: 17 },
            { name: "WGC 글로벌 금 수요 트렌드 4분기 보고서", date: "2027-01-28", impact: "높음", note: "중앙은행 연간 순매입 최종 집계", dDay: 65 },
            { name: "미국 11월 생산자물가지수 (PPI)", date: "2026-12-12", impact: "보통", note: "도매물가 선행 파악", dDay: 18 }
        ],
        dataSources: [
            { name: "FRED (세인트루이스 연준)", url: "https://fred.stlouisfed.org", target: "10년 TIPS(DFII10), 10년국채(DGS10), BEI(T10YIE), 장단기금리차(T10Y2Y), CPI, M2" },
            { name: "World Gold Council (WGC)", url: "https://www.gold.org", target: "중앙은행 분기 매입량, 글로벌 ETF 톤수, 분기 수요 트렌드(Gold Demand Trends)" },
            { name: "CFTC (미국 상품선물거래위원회)", url: "https://www.cftc.gov", target: "COMEX 금 선물 COT 리포트 (투기적 순매수 포지션)" },
            { name: "TradingView / Yahoo Finance", url: "https://kr.tradingview.com", target: "실시간 금(XAUUSD), 은(XAGUSD), 구리(HG1!), DXY, USDKRW, VIX 차트" },
            { name: "KRX 금시장 / 관세청", url: "https://open.krx.co.kr", target: "국내 금 1g당 거래가격, 한국 세관 수출입 통계" }
        ]
    }
};

// 브라우저 및 Node 환경 지원
if (typeof window !== 'undefined') {
    window.GOLD_DATA = GOLD_DATA;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = GOLD_DATA;
}
