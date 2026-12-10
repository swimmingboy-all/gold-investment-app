# Gold Matrix — 금 투자 지표 관찰 & 판단 보조 대시보드

금 가격에 영향을 주는 거시·수급 지표를 매일 자동 수집하고, **사람이 읽을 수 있는 규칙 표**로 채점해
"지금 금에 우호적인 환경인가"를 −100 ~ +100 점수로 요약하는 개인용 정적 웹앱입니다.

> 규칙 기반 지표 요약이며 투자 권유가 아닙니다.

---

## 실행

- **로컬**: `index.html` 더블클릭 (또는 `run_app.bat`, PowerShell `.\server.ps1` → http://localhost:8088)
- **웹**: GitHub Pages (Settings → Pages → `main` / root)

빌드 단계가 없습니다. 데이터 파일도 `<script>`로 읽는 `.js` 형식이라 `file://`에서 그대로 동작합니다.

---

## 구조

```
index.html                 화면
css/style.css
js/
  indicatorDefs.js         [사람] 지표 정의 — 이름, 단위, 출처, 설명, 어떤 시계열을 쓰는지
  scoringRules.js          [사람] 채점 규칙 표, 프리셋 가중치, 시그널 구간 (채점 기준의 유일한 출처)
  dataStore.js             정의 + 히스토리 + 수동 입력 + 실시간 시세 → 화면용 모델
  scoringEngine.js         규칙 표로 지표·카테고리·종합 점수 계산
  domestic.js              국내 투자 탭 (KRX·김치 프리미엄, 세후 비교, 보유 현황)
  alerts.js                알림 판단 로직 (Node·브라우저 공용 순수 함수)
  apiService.js            브라우저에서 현재 금·은·환율 조회 ('현재 시세 동기화' 버튼)
  charts.js                Chart.js 차트 (모두 history.js 기반)
  app.js                   화면 컨트롤러
data/
  history.js               [봇] 일·주·월 시계열 (5년 백필 후 매일 누적)
  latest.js                [봇] 현물 시세, 기간 레인지, 원천별 수집 상태
  manual_inputs.js         [사람] 공식 API가 없는 지표 (WGC 중앙은행 매입, ISM, GPR 등)
scripts/
  fetch_latest_data.py     수집기 — data/history.js, data/latest.js 를 통째로 생성
  jsdata.py                JS 데이터 파일 읽기/쓰기
  notify.js                텔레그램 알림 (data/alert_state.json 과 비교)
  loadModel.js             Node 에서 브라우저와 같은 순서로 모듈 로드
config/alerts.json         알림 조건
tests/
  scoring.spec.js          규칙·엔진·스토어 테스트
  run.js / run.html        Node(CI) / 브라우저 실행기
```

봇은 `data/history.js`, `data/latest.js`만 씁니다. 사람이 고치는 파일은 건드리지 않습니다.

---

## 데이터 원천

| 원천 | 지표 | 주기 | 키 |
|---|---|---|---|
| 미 재무부 금리 곡선 XML | 10Y TIPS, 10Y·2Y·3M 국채 → BEI, 장단기 금리차 | 일 | 불필요 |
| Yahoo Finance | 금·은·구리 선물, S&P500, DXY, VIX, USD/KRW, GLD+IAU 순자산 | 일 | 불필요 |
| CFTC 공개 API | COMEX 금 선물 비상업 순포지션 | 주 | 불필요 |
| gold-api.com / open.er-api.com | 현물 금·은, USD/KRW·CNY | 일 | 불필요 |
| FRED API | 연준 금리, CPI, 근원 PCE, PPI, 실업률, 비농업 고용, M2 | 월 | `FRED_API_KEY` |
| 공공데이터포털 (금융위원회_일반상품시세정보) | KRX 금현물 1Kg 종가(원/g) → 김치 프리미엄 | 일 (다음 영업일 13시 이후 제공) | `DATA_GO_KR_KEY` |
| 수동 입력 | 중앙은행 매입(WGC), 중국·인도 수요, US Mint, LBMA, ISM, GPR | 월·분기 | — |

### GitHub Secret 등록

Settings → Secrets and variables → Actions → New repository secret

| 이름 | 용도 |
|---|---|
| `FRED_API_KEY` | 월간 거시 지표 ([무료 발급](https://fredaccount.stlouisfed.org/apikeys)) |
| `DATA_GO_KR_KEY` | KRX 금 시세 ([금융위원회_일반상품시세정보 활용 신청](https://www.data.go.kr/data/15094805/openapi.do), 승인 후 마이페이지의 일반 인증키. 인코딩/디코딩 키 모두 가능) |
| `TELEGRAM_BOT_TOKEN` | 텔레그램 알림 봇 토큰 (아래 '알림' 참고) |
| `TELEGRAM_CHAT_ID` | 알림을 받을 대화 ID |

KRX 키를 등록한 뒤 첫 수집 로그(Actions → 실행 기록 → `[7/7]` 단계)에 `OK`가 보이면 정상입니다.
실패하면 같은 줄에 원인(키 미등록, 응답 필드 이름 등)이 찍힙니다. 이 데이터는 공공누리 제4유형(비상업·변경금지)이므로 개인용으로만 쓰세요.

---

## 알림 (텔레그램)

매일 수집 직후 `scripts/notify.js`가 어제 상태(`data/alert_state.json`)와 비교해 **변화가 있을 때만** 보냅니다.

| 알림 | 조건 (`config/alerts.json`) |
|---|---|
| 등급 변경 | 종합 등급이 바뀜 (예: 중립 → 우호) |
| 점수 급변 | 등급은 같지만 점수가 `scoreChange`(기본 15)점 이상 움직임 |
| 지표 구간 이동 | 지표 점수가 다른 구간으로 넘어감 (최대 6개 표시) |
| 갱신 필요 | 수동 입력 지표가 오래되어 점수에서 빠짐 |
| 김치 프리미엄 | `kimchiPremium`(기본 3%)을 넘거나 다시 내려옴 |
| 수집 실패 | 정상이던 원천이 실패로 바뀜 |
| 일정 임박 | FOMC · 고용 · CPI · PPI · PCE 공식 일정 1~2일 전 (한 번만) |

**설정 방법**
1. 텔레그램에서 `@BotFather` → `/newbot` → 봇 토큰 받기 → Secret `TELEGRAM_BOT_TOKEN`
2. 만든 봇에게 아무 메시지나 보낸 뒤 브라우저로 `https://api.telegram.org/bot<토큰>/getUpdates` 열기 → `"chat":{"id":...}` 숫자 → Secret `TELEGRAM_CHAT_ID`
3. Actions → Daily Gold Indicators Auto-Update → **Run workflow** → '텔레그램 테스트 메시지 보내기' 체크 → 실행

첫 실행은 기준 상태만 저장합니다(변화 알림 없음). 미리보기: `node scripts/notify.js --dry-run`.

---

## 국내 투자 탭

- **KRX 실거래가 · 김치 프리미엄**: KRX 1g 종가 ÷ (COMEX 전일 종가 × 당일 환율 ÷ 31.1035) − 1. 3% 이상이면 경고.
- **원화 금값 분해**: 원화 금값 변화를 국제 금값 변화와 환율 변화로 나눠 봅니다.
- **세후 수익 비교**: KRX 금현물 · 국내 금 ETF · 해외 금 ETF · 골드뱅킹 · 골드바. 수수료는 가정치(화면에서 수정), 세율은 2026-12 기준 일반 규정이라 투자 전 확인이 필요합니다.
- **내 보유 현황**: 매매 기록 → 이동평균 단가, 평가·실현 손익, 목표 비중까지 남은 금액. **이 브라우저 localStorage에만 저장**되며 JSON 내보내기/가져오기로 백업합니다.

### 자동 갱신

`.github/workflows/daily-update.yml` 이 화~토 09:30 KST(미국 월~금 장 마감 후)에 실행됩니다.
테스트 → 수집 → 결과 검증(테스트 재실행) → 커밋 순서이며, 검증에 실패하면 커밋하지 않고 워크플로가 실패로 표시됩니다.
Actions 탭의 **Run workflow** 버튼으로 수동 실행할 수 있습니다.

---

## 채점 방식

1. **지표 점수 (−2 ~ +2)** — `js/scoringRules.js`의 구간표로 계산합니다.
   - `level`: 현재 값으로 채점 (예: 10Y TIPS 1.5% 미만 +2 … 2.6% 이상 −2)
   - `change`: N일 변화로 채점 (예: 연준 금리 6개월 변화, ETF 보유량 3개월 변화)
   - `none`: 표시 전용 (원/달러 환율, 금·주식 상관계수)
2. **카테고리 점수** = 채점 가능한 지표 평균 × 50
3. **종합 점수** = 프리셋 가중치로 가중 평균 (채점 불가 카테고리는 빼고 재정규화)

데이터가 발표 주기의 약 2배보다 오래되면 '오래됨'으로 표시하고 점수에서 뺍니다.

| 카테고리 | 균형형 가중치 |
|---|---:|
| 1. 실질 금리 | 30% |
| 2. 달러 | 20% |
| 3. 인플레이션 | 10% |
| 4. 경기 · 고용 · 금리차 | 10% |
| 5. 위험 · 심리 | 10% |
| 6. 수급 | 20% |
| 7. 상대 가치 | 참고 (0%) |

| 종합 점수 | 등급 |
|---|---|
| +60 이상 | 강한 우호 |
| +20 ~ +59 | 우호 |
| −19 ~ +19 | 중립 |
| −59 ~ −20 | 비우호 |
| −60 이하 | 강한 비우호 |

요약 화면의 **점수 분해** 표에서 지표별 기여도를, **점수 추이**에서 과거 시점에 같은 규칙을 적용한 결과와
등급별 이후 금 가격 변화를 볼 수 있습니다(사후 맞춤이 섞여 있으므로 규칙 점검용입니다).

---

## 유지보수

- **수동 지표 갱신**: `data/manual_inputs.js`의 `value`·`prev`·`asOf`를 고치고, 원문과 대조했으면 `verified: true`.
- **채점 기준 조정**: `js/scoringRules.js`만 고치면 됩니다. 테스트가 규칙 형식(오름차순 경계, ±2 양쪽 구간)을 검사합니다.
- **테스트**: `node tests/run.js` 또는 브라우저로 `tests/run.html` 열기.
- **수집기 로컬 실행**: `python scripts/fetch_latest_data.py` (FRED 키 없으면 월간 지표는 기존 값 유지)

## 라이선스
MIT
