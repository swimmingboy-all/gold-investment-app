/**
 * indicatorsData.js
 * 금 가격 영향 8대 핵심 지표 데이터 및 메타데이터 정의
 */

const GOLD_DATA = {
    // 현재 금 시세 정보 (2024~2026 트렌드 반영)
    meta: {
        goldUSD: 3774.45, // 온스당 USD
        goldKRW_g: 160050, // g당 원화 가격
        goldKRW_don: 600188, // 돈(3.75g)당 원화 가격
        usdkrw: 1318.9,
        dxy: 104.792,
        us10y: 5.01,
        us10yTips: 2.88,
        updatedAt: "2026-12-09 20:48:01 KST (FRED API + 미 재무부 공식 동기화)",
        // 최근 3개월 / 6개월 / 1년간 최고·최저 금값 및 레인지 통계
        ranges: {
            "3m": {
                        "high": 4444.9,
                        "low": 3425.2,
                        "vsHigh": -15.1,
                        "vsLow": 10.2,
                        "pos": 34.3
            },
            "6m": {
                        "high": 4755.0,
                        "low": 3425.2,
                        "vsHigh": -20.6,
                        "vsLow": 10.2,
                        "pos": 26.3
            },
            "1y": {
                        "high": 5586.2,
                        "low": 3425.2,
                        "vsHigh": -32.4,
                        "vsLow": 10.2,
                        "pos": 16.2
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
