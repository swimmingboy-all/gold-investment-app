#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fetch_latest_data.py — Gold Matrix 데이터 수집기

공식/공개 원천에서 시계열을 받아 두 개의 데이터 파일을 통째로 생성한다.
  data/history.js  일별(daily) · 주별(weekly) · 월별(monthly) 시계열 (단일 진실 원천)
  data/latest.js   현물 시세, 기간 레인지, 원천별 수집 상태

채점은 하지 않는다 (채점 규칙은 js/scoringRules.js 한 곳에만 존재).
히스토리가 비어 있으면 5년치를 자동 백필하고, 이후에는 최근 구간만 덧붙인다(upsert).
이미 저장된 행은 원천이 실패해도 지워지지 않는다.

원천
  미 재무부 XML    10Y TIPS 실질금리, 10Y·2Y·3M 명목금리          (키 불필요)
  Yahoo Finance    금(GC=F)·은(SI=F)·구리(HG=F)·S&P500·DXY·VIX·USD/KRW (키 불필요)
  CFTC 공개 API    COMEX 금 선물 비상업(투기) 순포지션, 주간          (키 불필요)
  Yahoo quote      GLD+IAU 순자산 → 보유 금 톤수 환산, 일간 누적       (키 불필요)
  gold-api.com     금·은 현물 /  open.er-api.com  USD/KRW·CNY 현재값  (키 불필요)
  FRED API         연준금리·CPI·근원PCE·PPI·실업률·비농업고용·M2, 월간 (FRED_API_KEY 필요)
"""

import datetime
import http.cookiejar
import json
import os
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jsdata import read_js_data, write_js_data  # noqa: E402

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HISTORY_PATH = os.path.join(BASE_DIR, 'data', 'history.js')
LATEST_PATH = os.path.join(BASE_DIR, 'data', 'latest.js')

FRED_API_KEY = os.environ.get('FRED_API_KEY', '').strip()
DATA_GO_KR_KEY = os.environ.get('DATA_GO_KR_KEY', '').strip()
UA = {'User-Agent': 'Mozilla/5.0'}
KST = datetime.timezone(datetime.timedelta(hours=9))

BACKFILL_YEARS = 5
KEEP_YEARS = 10

YAHOO_SYMBOLS = {
    'gold': 'GC=F',
    'silver': 'SI=F',
    'copper': 'HG=F',
    'sp500': '^GSPC',
    'dxy': 'DX-Y.NYB',
    'vix': '^VIX',
    'usdkrw': 'KRW=X',
}

DECIMALS = {
    'gold': 2, 'silver': 3, 'copper': 4, 'sp500': 2, 'dxy': 3, 'vix': 2, 'usdkrw': 2,
    'us10y_tips': 2, 'us10y_nominal': 2, 'us2y': 2, 'us3m': 2, 'etf_tons': 1,
    'cot_net': 0, 'krx_gold_g': 0,
    'fed_funds': 2, 'unrate': 1, 'nfp_change': 0, 'm2': 1,
    'cpi_yoy': 2, 'core_pce_yoy': 2, 'ppi_yoy': 2,
}

def log(msg):
    print(msg, flush=True)

# ════════════════════════════════════════════════
# HTTP
# ════════════════════════════════════════════════

def fetch_raw(url, headers=None, timeout=15, retries=2, opener=None, quiet=False):
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=headers or UA)
            op = opener.open if opener else urllib.request.urlopen
            with op(req, timeout=timeout) as res:
                return res.read()
        except Exception as e:  # noqa: BLE001
            last = e
            if attempt < retries:
                time.sleep(1.5 * (attempt + 1))
    if not quiet:
        log(f"  [WARN] 요청 실패 ({url.split('?')[0][:70]}): {last}")
    return None

def fetch_json(url, headers=None, timeout=15):
    raw = fetch_raw(url, headers=headers, timeout=timeout)
    if raw is None:
        return None
    try:
        return json.loads(raw.decode('utf-8'))
    except Exception as e:  # noqa: BLE001
        log(f"  [WARN] JSON 파싱 실패: {e}")
        return None

# ════════════════════════════════════════════════
# 시계열 테이블 (열 지향 ↔ 행 사전)
# ════════════════════════════════════════════════

def table_to_rows(table):
    rows = {}
    if not table:
        return rows
    dates = table.get('dates', [])
    cols = [k for k in table if k != 'dates']
    for i, d in enumerate(dates):
        rows[d] = {c: table[c][i] for c in cols if i < len(table[c]) and table[c][i] is not None}
    return rows

def rows_to_table(rows, preferred_cols=()):
    dates = sorted(rows)
    cols = list(preferred_cols)
    for d in dates:
        for c in rows[d]:
            if c not in cols:
                cols.append(c)
    table = {'dates': dates}
    for c in cols:
        table[c] = [rows[d].get(c) for d in dates]
    return table

def upsert(rows, date, col, value):
    if value is None:
        return
    dec = DECIMALS.get(col)
    if dec is not None:
        value = round(float(value), dec)
        if dec == 0:
            value = int(value)
    rows.setdefault(date, {})[col] = value

def count_col(rows, col):
    return sum(1 for r in rows.values() if r.get(col) is not None)

def last_date_of(rows, col):
    ds = [d for d, r in rows.items() if r.get(col) is not None]
    return max(ds) if ds else None

# ════════════════════════════════════════════════
# 1. Yahoo Finance 일별 시계열
# ════════════════════════════════════════════════

def fetch_yahoo_series(symbol, rng):
    """[(date, close, high, low)] 오름차순. 날짜는 거래소 현지 기준."""
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?range={rng}&interval=1d"
    data = fetch_json(url, timeout=20)
    try:
        res = data['chart']['result'][0]
        offset = res['meta'].get('gmtoffset', 0) or 0
        q = res['indicators']['quote'][0]
        out = {}
        for t, c, h, lo in zip(res['timestamp'], q['close'], q['high'], q['low']):
            if c is None:
                continue
            d = datetime.datetime.fromtimestamp(t + offset, datetime.timezone.utc).date().isoformat()
            out[d] = (c, h if h is not None else c, lo if lo is not None else c)
        return [(d, *out[d]) for d in sorted(out)]
    except Exception:  # noqa: BLE001
        return []

def compute_ranges(gold_series, today):
    """금 선물 고가/저가로 3M·6M·1Y 레인지 계산."""
    ranges = {}
    for key, days in (('3m', 91), ('6m', 182), ('1y', 365)):
        start = (today - datetime.timedelta(days=days)).isoformat()
        win = [r for r in gold_series if r[0] >= start]
        if not win:
            return None
        ranges[key] = {'high': round(max(r[2] for r in win), 1), 'low': round(min(r[3] for r in win), 1)}
    return ranges

# ════════════════════════════════════════════════
# 2. 미 재무부 금리 곡선 XML
# ════════════════════════════════════════════════

TREASURY_NS = {
    'd': 'http://schemas.microsoft.com/ado/2007/08/dataservices',
    'm': 'http://schemas.microsoft.com/ado/2007/08/dataservices/metadata',
    'atom': 'http://www.w3.org/2005/Atom',
}
TREASURY_FEEDS = {
    'daily_treasury_real_yield_curve': {'TC_10YEAR': 'us10y_tips'},
    'daily_treasury_yield_curve': {'BC_10YEAR': 'us10y_nominal', 'BC_2YEAR': 'us2y', 'BC_3MONTH': 'us3m'},
}

def fetch_treasury_year(feed, year):
    url = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml"
           f"?data={feed}&field_tdr_date_value={year}")
    raw = fetch_raw(url, timeout=30)
    if not raw:
        return []
    out = []
    try:
        root = ET.fromstring(raw)
        for entry in root.findall('atom:entry', TREASURY_NS):
            props = entry.find('atom:content', TREASURY_NS).find('m:properties', TREASURY_NS)
            d_el = props.find('d:NEW_DATE', TREASURY_NS)
            if d_el is None or not d_el.text:
                continue
            vals = {}
            for field, col in TREASURY_FEEDS[feed].items():
                el = props.find(f'd:{field}', TREASURY_NS)
                if el is not None and el.text:
                    vals[col] = float(el.text)
            out.append((d_el.text.split('T')[0], vals))
    except Exception as e:  # noqa: BLE001
        log(f"  [WARN] 재무부 XML 파싱 오류 ({feed} {year}): {e}")
    return out

# ════════════════════════════════════════════════
# 3. CFTC COT (공식 공개 API, Legacy Futures-Only)
# ════════════════════════════════════════════════

def fetch_cot(limit):
    params = urllib.parse.urlencode({
        'cftc_contract_market_code': '088691',
        '$order': 'report_date_as_yyyy_mm_dd DESC',
        '$limit': str(limit),
        '$select': 'report_date_as_yyyy_mm_dd,noncomm_positions_long_all,noncomm_positions_short_all',
    })
    data = fetch_json(f"https://publicreporting.cftc.gov/resource/6dca-aqww.json?{params}", timeout=30)
    out = []
    for r in data or []:
        try:
            d = r['report_date_as_yyyy_mm_dd'][:10]
            out.append((d, int(r['noncomm_positions_long_all']) - int(r['noncomm_positions_short_all'])))
        except (KeyError, ValueError, TypeError):
            continue
    return sorted(out)

# ════════════════════════════════════════════════
# 4. 금 ETF(GLD+IAU) 보유량 — 순자산 ÷ 금 가격
# ════════════════════════════════════════════════

def fetch_etf_tons(gold_usd):
    if not gold_usd:
        return None
    try:
        cj = http.cookiejar.CookieJar()
        opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
        fetch_raw('https://fc.yahoo.com', opener=opener, timeout=8, retries=0, quiet=True)  # 쿠키만 받으면 됨 (404 정상)
        crumb_raw = fetch_raw('https://query1.finance.yahoo.com/v1/test/getcrumb', opener=opener, timeout=8)
        crumb = crumb_raw.decode('utf-8').strip() if crumb_raw else ''
        if not crumb:
            return None
        raw = fetch_raw(f'https://query1.finance.yahoo.com/v7/finance/quote?symbols=GLD,IAU&crumb={urllib.parse.quote(crumb)}',
                        opener=opener, timeout=10)
        results = json.loads(raw.decode('utf-8')).get('quoteResponse', {}).get('result', []) if raw else []
        total = sum((r.get('netAssets') or 0) for r in results)
        if total <= 0:
            return None
        return total / gold_usd / 32150.746  # troy oz per metric ton
    except Exception as e:  # noqa: BLE001
        log(f"  [WARN] ETF 보유량 조회 오류: {e}")
        return None

# ════════════════════════════════════════════════
# 5. FRED 월간 거시 지표 (API 키 필요)
# ════════════════════════════════════════════════

def fred_observations(series_id, start):
    params = urllib.parse.urlencode({
        'series_id': series_id, 'api_key': FRED_API_KEY, 'file_type': 'json',
        'observation_start': start, 'sort_order': 'asc',
    })
    data = fetch_json(f"https://api.stlouisfed.org/fred/series/observations?{params}", timeout=20)
    out = []
    for o in (data or {}).get('observations', []):
        try:
            out.append((o['date'], float(o['value'])))
        except (KeyError, ValueError, TypeError):
            continue
    return out

def yoy_series(obs):
    by_date = dict(obs)
    out = []
    for d, v in obs:
        y, m, _ = d.split('-')
        prev = by_date.get(f"{int(y) - 1:04d}-{m}-01")
        if prev:
            out.append((d, (v / prev - 1) * 100))
    return out

def collect_fred(monthly, today):
    if not FRED_API_KEY:
        return {'ok': False, 'note': 'FRED_API_KEY 없음 — 월간 지표는 기존 값 유지 (GitHub Actions에서 자동 갱신)'}
    start = f"{today.year - BACKFILL_YEARS - 2}-01-01"
    got = 0
    simple = {'FEDFUNDS': 'fed_funds', 'UNRATE': 'unrate', 'M2SL': 'm2'}
    for sid, col in simple.items():
        for d, v in fred_observations(sid, start):
            upsert(monthly, d, col, v)
            got += 1
    for sid, col in {'CPIAUCSL': 'cpi_yoy', 'PCEPILFE': 'core_pce_yoy', 'PPIACO': 'ppi_yoy'}.items():
        for d, v in yoy_series(fred_observations(sid, start)):
            upsert(monthly, d, col, v)
            got += 1
    payems = fred_observations('PAYEMS', start)
    for (d0, v0), (d1, v1) in zip(payems, payems[1:]):
        upsert(monthly, d1, 'nfp_change', v1 - v0)
        got += 1
    ok = got > 0
    as_of = max((last_date_of(monthly, c) or '') for c in ('fed_funds', 'unrate', 'cpi_yoy', 'core_pce_yoy', 'ppi_yoy', 'm2')) or None
    return {'ok': ok, 'asOf': as_of, 'note': f'{got}개 관측치' if ok else 'FRED 응답 없음'}

# FRED 릴리스 ID → 화면/알림용 이름. 예정일은 include_release_dates_with_no_data 로 받는다.
FRED_RELEASES = {
    50: ('nfp', '미국 고용보고서 (비농업 고용 · 실업률)', '고용보고서', 4),
    10: ('cpi', '미국 소비자물가 (CPI)', 'CPI', 4),
    46: ('ppi', '미국 생산자물가 (PPI)', 'PPI', 3),
    54: ('pce', '미국 개인소득·지출 (PCE 물가)', 'PCE', 3),
}

def fetch_release_calendar(today):
    """공식 발표 예정일 [{id, name, short, date, impact}] (미국 날짜). 키 없거나 실패 시 []"""
    if not FRED_API_KEY:
        return []
    out = []
    for rid, (key, name, short, impact) in FRED_RELEASES.items():
        params = urllib.parse.urlencode({
            'release_id': rid, 'api_key': FRED_API_KEY, 'file_type': 'json',
            'include_release_dates_with_no_data': 'true', 'realtime_start': today.isoformat(),
            'sort_order': 'asc', 'limit': 3,
        })
        data = fetch_json(f"https://api.stlouisfed.org/fred/release/dates?{params}", timeout=20)
        for r in (data or {}).get('release_dates', []):
            d = r.get('date')
            if d and d >= today.isoformat():
                out.append({'id': key, 'name': name, 'short': short, 'date': d, 'impact': impact})
    return sorted(out, key=lambda e: e['date'])

# ════════════════════════════════════════════════
# 5-2. KRX 금현물 종가 (공공데이터포털 금융위원회_일반상품시세정보, DATA_GO_KR_KEY 필요)
#   데이터는 기준일 다음 영업일 13시 이후 제공 → 매일 실행 시 1~2 영업일 지연이 정상.
#   응답 구조가 예상과 다르면 실제 필드 이름을 로그에 남긴다 (Actions 로그에서 확인).
# ════════════════════════════════════════════════

KRX_ENDPOINTS = [
    'https://apis.data.go.kr/1160100/GetGeneralProductInfoService_V2/getGoldPriceInfo',
    'https://apis.data.go.kr/1160100/service/GetGeneralProductInfoService/getGoldPriceInfo',
]

def krx_page(endpoint, params):
    """(items, totalCount, error, info) 반환. info 는 0건일 때 원인 파악용 응답 요약."""
    key = DATA_GO_KR_KEY
    key_part = 'serviceKey=' + (key if '%' in key else urllib.parse.quote(key, safe=''))  # 인코딩/디코딩 키 모두 허용
    url = f"{endpoint}?{key_part}&{urllib.parse.urlencode({**params, 'resultType': 'json'})}"
    raw = fetch_raw(url, timeout=30, retries=1, quiet=True)
    if raw is None:
        return None, 0, '응답 없음', ''
    try:
        data = json.loads(raw.decode('utf-8'))
    except Exception:  # noqa: BLE001 — 키 오류 등은 XML로 옴
        return None, 0, '비JSON 응답: ' + raw.decode('utf-8', 'replace')[:160].replace('\n', ' '), ''
    try:
        header, body = data['response']['header'], data['response']['body']
    except (KeyError, TypeError):
        return None, 0, f'예상과 다른 응답 구조: {json.dumps(data, ensure_ascii=False)[:160]}', ''
    if str(header.get('resultCode')) not in ('00', '0', '0000'):
        return None, 0, f"resultCode={header.get('resultCode')} {header.get('resultMsg')}", ''
    items_box = body.get('items')
    items = (items_box.get('item') if isinstance(items_box, dict) else None) or []
    if isinstance(items, dict):
        items = [items]
    info = f"totalCount={body.get('totalCount')}, resultMsg={header.get('resultMsg')}, body={json.dumps(body, ensure_ascii=False)[:120]}"
    return items, int(body.get('totalCount') or 0), None, info

def collect_krx(daily, today):
    if not DATA_GO_KR_KEY:
        return {'ok': False, 'note': 'DATA_GO_KR_KEY 없음 — KRX 금 시세·김치 프리미엄 미수집'}
    backfill = count_col(daily, 'krx_gold_g') < 200
    begin = (today - datetime.timedelta(days=365 * BACKFILL_YEARS if backfill else 30)).strftime('%Y%m%d')
    begin_iso = f'{begin[:4]}-{begin[4:6]}-{begin[6:]}'
    errors = []  # 엔드포인트별 가장 구체적인 실패 원인
    for endpoint in KRX_ENDPOINTS:
        tag = endpoint.split('/')[-2]
        ep_err, zero_info = None, []
        # 날짜 조건으로 0건이면 조건 없이 다시 조회해 로컬에서 날짜를 거른다
        for flt in ({'beginBasDt': begin}, {}):
            got, names, page, rows_per = 0, set(), 1, 1000
            while page <= 20:
                items, total, err, info = krx_page(endpoint, {'numOfRows': rows_per, 'pageNo': page, **flt})
                if err:
                    ep_err = err
                    break
                if not items and page == 1:
                    zero_info.append(f"{'기간조회' if flt else '전체조회'} 0건({info})")
                for it in items:
                    name = str(it.get('itmsNm', ''))
                    names.add(name)
                    if '1kg' not in name.lower():  # 미니금(100g) 제외, 1Kg 상품 종가 사용
                        continue
                    try:
                        d = str(it['basDt'])
                        price = float(str(it['clpr']).replace(',', ''))
                    except (KeyError, ValueError):
                        ep_err = f'필드 이름 확인 필요: {sorted(it.keys())}'
                        continue
                    if not 30000 < price < 2000000:  # 원/g 범위 밖이면 단위가 다른 것
                        ep_err = f'가격 단위 확인 필요: {name} {price}'
                        continue
                    iso = f'{d[:4]}-{d[4:6]}-{d[6:8]}'
                    if iso >= begin_iso:
                        upsert(daily, iso, 'krx_gold_g', price)
                        got += 1
                if not items or page * rows_per >= total:
                    break
                page += 1
            if got:
                how = '' if flt else ', 날짜 조건 없이 조회'
                return {'ok': True, 'asOf': last_date_of(daily, 'krx_gold_g'), 'note': f'{got}일치 ({tag}{how})'}
            if ep_err:
                break
            if names:
                ep_err = f'1Kg 상품을 찾지 못함. 종목명: {sorted(names)[:5]}'
                break
        errors.append(f"{tag}: {ep_err or ' / '.join(zero_info) or '데이터 없음'}")
    return {'ok': False, 'asOf': last_date_of(daily, 'krx_gold_g'), 'note': ' || '.join(errors)}

# ════════════════════════════════════════════════
# 6. 현물 시세 (현재값)
# ════════════════════════════════════════════════

def fetch_spot():
    out = {}
    g = fetch_json("https://api.gold-api.com/price/XAU")
    if g and (g.get('price') or 0) > 1000:
        out['gold'] = round(g['price'], 2)
    s = fetch_json("https://api.gold-api.com/price/XAG")
    if s and (s.get('price') or 0) > 5:
        out['silver'] = round(s['price'], 3)
    fx = fetch_json("https://open.er-api.com/v6/latest/USD")
    if fx and 'rates' in fx:
        if fx['rates'].get('KRW'):
            out['usdkrw'] = round(fx['rates']['KRW'], 2)
        if fx['rates'].get('CNY'):
            out['usdcny'] = round(fx['rates']['CNY'], 4)
    return out

# ════════════════════════════════════════════════
# 검증 & 메인
# ════════════════════════════════════════════════

def validate(old_hist, new_hist):
    problems = []
    for key in ('daily', 'weekly', 'monthly'):
        old_n = len((old_hist or {}).get(key, {}).get('dates', []))
        new_n = len(new_hist[key]['dates'])
        if new_n < old_n:
            problems.append(f"{key} 행 수 감소 {old_n} -> {new_n}")
        t = new_hist[key]
        for c in t:
            if len(t[c]) != len(t['dates']):
                problems.append(f"{key}.{c} 길이 불일치")
    if not new_hist['daily']['dates']:
        problems.append("daily 테이블이 비어 있음")
    elif 'gold' not in new_hist['daily']:
        problems.append("daily.gold 열 없음")
    return problems

def main():
    now = datetime.datetime.now(datetime.timezone.utc)
    today = now.date()
    us_date = (now - datetime.timedelta(hours=5)).date().isoformat()  # 미국 동부 기준 영업일(근사)

    old_hist = read_js_data(HISTORY_PATH)
    old_latest = read_js_data(LATEST_PATH) or {}
    daily = table_to_rows((old_hist or {}).get('daily'))
    weekly = table_to_rows((old_hist or {}).get('weekly'))
    monthly = table_to_rows((old_hist or {}).get('monthly'))
    sources = {}

    log("=" * 64)
    log("Gold Matrix 데이터 수집기")
    log("=" * 64)

    # 1) Yahoo 일별 시세
    backfill_market = count_col(daily, 'gold') < 900
    log(f"\n[1/7] Yahoo Finance 일별 시세 ({'5년 백필' if backfill_market else '최근 3개월 갱신'})")
    gold_series = []
    ok_cols = []
    yahoo_last = {}  # col → (date, close) — 현물 API 실패 시 대체값
    for col, sym in YAHOO_SYMBOLS.items():
        rng = '5y' if backfill_market else ('1y' if col == 'gold' else '3mo')
        series = fetch_yahoo_series(sym, rng)
        if col == 'gold':
            gold_series = series
        if series:
            yahoo_last[col] = (series[-1][0], series[-1][1])
        for d, c, _h, _l in series:
            upsert(daily, d, col, c)
        if series:
            ok_cols.append(col)
            log(f"  [OK] {col:7s} {sym:9s} {len(series):5d}행, 최근 {series[-1][0]} = {series[-1][1]:.4g}")
    sources['yahoo'] = {'ok': len(ok_cols) == len(YAHOO_SYMBOLS), 'asOf': last_date_of(daily, 'gold'),
                        'note': f"{len(ok_cols)}/{len(YAHOO_SYMBOLS)} 종목"}
    ranges = compute_ranges(gold_series, today) if gold_series else None

    # 2) 미 재무부 금리
    backfill_rates = count_col(daily, 'us10y_tips') < 900
    years = list(range(today.year - BACKFILL_YEARS, today.year + 1)) if backfill_rates else \
        ([today.year - 1, today.year] if today.month == 1 else [today.year])
    log(f"\n[2/7] 미 재무부 금리 곡선 ({years[0]}~{years[-1]})")
    n_rates = 0
    for feed in TREASURY_FEEDS:
        for y in years:
            for d, vals in fetch_treasury_year(feed, y):
                for col, v in vals.items():
                    upsert(daily, d, col, v)
                    n_rates += 1
    tips_asof = last_date_of(daily, 'us10y_tips')
    sources['treasury'] = {'ok': n_rates > 0, 'asOf': tips_asof, 'note': f'{n_rates}개 관측치'}
    if n_rates:
        r = daily[tips_asof]
        log(f"  [OK] {tips_asof}: TIPS {r.get('us10y_tips')}%, 10Y {r.get('us10y_nominal')}%, "
            f"2Y {r.get('us2y')}%, 3M {r.get('us3m')}%")

    # 3) CFTC COT
    limit = 300 if len(weekly) < 200 else 12
    log(f"\n[3/7] CFTC COMEX 금 선물 투기적 순포지션 (최근 {limit}주)")
    cot = fetch_cot(limit)
    for d, net in cot:
        upsert(weekly, d, 'cot_net', net)
    sources['cftc'] = {'ok': bool(cot), 'asOf': last_date_of(weekly, 'cot_net'), 'note': f'{len(cot)}주'}
    if cot:
        log(f"  [OK] {cot[-1][0]}: 순매수 {cot[-1][1]:,} 계약")

    # 4) 현물 시세
    log("\n[4/7] 현물 금·은 시세 및 환율")
    # gold-api.com 은 GitHub Actions 서버에서 막히는 것이 확인됨 → 같은 실행에서 받은 Yahoo 최근 종가로 대체.
    # 이전 실행의 값을 새 시각으로 다시 쓰지 않는다 (오래된 값이 최신처럼 보이는 문제 방지).
    spot = fetch_spot()
    fallbacks = []
    for col, dec in (('gold', 2), ('silver', 3), ('usdkrw', 2)):
        if col not in spot and col in yahoo_last:
            d, v = yahoo_last[col]
            spot[col] = round(v, dec)
            fallbacks.append(f"{col}←Yahoo {YAHOO_SYMBOLS[col]} {d}")
    spot_ok = 'gold' in spot and 'usdkrw' in spot
    if spot:
        spot['asOf'] = now.isoformat(timespec='seconds')
        spot['fallbacks'] = fallbacks
        merged_spot = spot
    else:
        merged_spot = old_latest.get('spot', {})  # 아무것도 못 받으면 이전 값과 이전 시각 그대로
    note = ', '.join(f"{k}={spot[k]}" for k in ('gold', 'silver', 'usdkrw') if k in spot) or '응답 없음'
    if fallbacks:
        note += ' (현물 API 실패 → ' + ', '.join(fallbacks) + ' 종가로 대체)'
    sources['spot'] = {'ok': spot_ok, 'asOf': merged_spot.get('asOf'), 'note': note}
    log(f"  [{'OK' if spot_ok else 'WARN'}] {note}")

    # 5) ETF 보유량
    log("\n[5/7] 금 ETF(GLD+IAU) 보유량")
    gold_ref = spot.get('gold') or (gold_series[-1][1] if gold_series else None)
    tons = fetch_etf_tons(gold_ref)
    upsert(daily, us_date, 'etf_tons', tons)
    sources['etf'] = {'ok': tons is not None, 'asOf': last_date_of(daily, 'etf_tons'),
                      'note': f'{tons:,.0f}톤' if tons else '응답 없음'}
    log(f"  [{'OK' if tons else 'WARN'}] {sources['etf']['note']}")

    # 6) FRED 월간
    log("\n[6/7] FRED 월간 거시 지표")
    sources['fred'] = collect_fred(monthly, today)
    log(f"  [{'OK' if sources['fred']['ok'] else 'INFO'}] {sources['fred']['note']}")
    calendar = fetch_release_calendar(today)
    if calendar:
        log(f"  [OK] 공식 발표 일정 {len(calendar)}건: " + ', '.join(f"{e['short']} {e['date']}" for e in calendar[:4]))
    else:
        calendar = [e for e in old_latest.get('calendar', []) if e.get('date', '') >= today.isoformat()]

    # 7) KRX 금현물
    log("\n[7/7] KRX 금현물 종가 (공공데이터포털)")
    sources['krx'] = collect_krx(daily, today)
    log(f"  [{'OK' if sources['krx']['ok'] else 'INFO'}] {sources['krx']['note']}")

    # 오래된 행 정리
    cutoff = (today - datetime.timedelta(days=365 * KEEP_YEARS)).isoformat()
    for rows in (daily, weekly, monthly):
        for d in [d for d in rows if d < cutoff]:
            del rows[d]

    new_hist = {
        'daily': rows_to_table(daily, ['gold', 'silver', 'copper', 'sp500', 'dxy', 'vix', 'usdkrw',
                                        'us10y_tips', 'us10y_nominal', 'us2y', 'us3m', 'etf_tons', 'krx_gold_g']),
        'weekly': rows_to_table(weekly, ['cot_net']),
        'monthly': rows_to_table(monthly, ['fed_funds', 'cpi_yoy', 'core_pce_yoy', 'ppi_yoy',
                                            'unrate', 'nfp_change', 'm2']),
    }

    collected_any = any(s.get('ok') for k, s in sources.items() if k not in ('fred', 'krx'))
    if not collected_any:
        log("\n[ERROR] 모든 원천 수집 실패 — 파일을 갱신하지 않습니다.")
        sys.exit(1)

    problems = validate(old_hist, new_hist)
    if problems:
        log("\n[ERROR] 결과 검증 실패 — 파일을 쓰지 않습니다:")
        for p in problems:
            log(f"  - {p}")
        sys.exit(1)

    latest = {
        'generatedAt': now.isoformat(timespec='seconds'),
        'generatedAtKst': now.astimezone(KST).strftime('%Y-%m-%d %H:%M:%S KST'),
        'spot': merged_spot,
        'ranges': ranges or old_latest.get('ranges'),
        'calendar': calendar,
        'sources': sources,
    }

    write_js_data(HISTORY_PATH, 'GOLD_HISTORY', new_hist, compact=True)
    write_js_data(LATEST_PATH, 'GOLD_LATEST', latest)

    log("\n" + "=" * 64)
    log(f"완료: daily {len(new_hist['daily']['dates'])}행 / weekly {len(new_hist['weekly']['dates'])}행 / "
        f"monthly {len(new_hist['monthly']['dates'])}행")
    for name, s in sources.items():
        log(f"  {'✅' if s.get('ok') else '⚠️ '} {name:9s} 기준 {s.get('asOf') or '-':25s} {s.get('note', '')}")
    log("=" * 64)

if __name__ == '__main__':
    main()
