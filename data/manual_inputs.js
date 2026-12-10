/**
 * manual_inputs.js — 공식 무료 API가 없는 지표의 수동 입력 (사람이 관리하는 파일)
 *
 * 새 보고서가 나오면 value / prev / asOf / period 를 고쳐 커밋하세요.
 *   value  : 최신 값 (숫자)
 *   prev   : 직전 발표 값 (전기 대비 표시, 'prev' 기준 채점에 사용)
 *   asOf   : 해당 기간의 마지막 날 (YYYY-MM-DD). 오래되면 자동으로 '오래됨' 표시 후 점수에서 빠집니다.
 *   period : 화면에 보여줄 기간 표기
 *
 * ⚠️ 아래 값들은 이전 버전에서 옮겨 온 값으로, 원문 보고서와 대조 확인이 필요합니다(verified: false).
 *    확인을 마친 항목은 verified: true 로 바꾸세요. 화면에 '미확인' 표시가 사라집니다.
 */

const GOLD_MANUAL = {
    central_bank_net_buys: { value: 290, prev: 245, asOf: '2026-09-30', period: '2026년 3분기', source: 'WGC Gold Demand Trends', verified: false },
    china_demand:          { value: 145, prev: 132, asOf: '2026-10-31', period: '2026년 10월', source: 'SGE 인출량 (WGC 집계)', verified: false },
    india_premium:         { value: 2.5, prev: -4.0, asOf: '2026-10-31', period: '2026년 10월', source: 'WGC India market update', verified: false },
    us_mint_eagles:        { value: 48000, prev: 42000, asOf: '2026-11-30', period: '2026년 11월', source: 'US Mint sales figures', verified: false },
    lbma_vaults:           { value: 8420, prev: 8550, asOf: '2026-10-31', period: '2026년 10월말', source: 'LBMA London vault data', verified: false },
    ism_manufacturing:     { value: 48.5, prev: 47.2, asOf: '2026-11-30', period: '2026년 11월', source: 'ISM Report on Business', verified: false },
    ism_services:          { value: 52.1, prev: 53.5, asOf: '2026-11-30', period: '2026년 11월', source: 'ISM Report on Business', verified: false },
    geopolitical_risk:     { value: 168, prev: 155, asOf: '2026-10-31', period: '2026년 10월', source: 'Caldara & Iacoviello GPR', verified: false }
};

if (typeof window !== 'undefined') window.GOLD_MANUAL = GOLD_MANUAL;
if (typeof module !== 'undefined' && module.exports) module.exports = GOLD_MANUAL;
