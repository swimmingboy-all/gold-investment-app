/**
 * apiService.js — 브라우저에서 현재 시세(금·은·환율)를 직접 조회하는 모듈 (키 불필요)
 *
 * 결과는 GoldStore.setLive() 로 넘기고 localStorage 에 저장한다.
 * 저장된 값은 봇이 만든 data/latest.js 보다 새로울 때만 복원한다 (오래된 캐시가 최신 데이터를 덮지 않도록).
 */

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(id);
    }
}

async function firstOk(attempts) {
    for (const [name, fn] of attempts) {
        try {
            const v = await fn();
            if (v !== null && v !== undefined && Number.isFinite(v)) return { value: v, source: name };
        } catch (e) {
            console.warn(`[GoldApiService] ${name} 실패:`, e.message || e);
        }
    }
    return null;
}

const getJson = async (url) => { const r = await fetchWithTimeout(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };

const GoldApiService = {
    STORAGE_KEY: 'gold_matrix_live_v2',

    fetchUsdKrw() {
        return firstOk([
            ['open.er-api.com', async () => (await getJson('https://open.er-api.com/v6/latest/USD')).rates.KRW],
            ['frankfurter.app', async () => (await getJson('https://api.frankfurter.app/latest?from=USD&to=KRW')).rates.KRW]
        ]);
    },

    fetchGold() {
        const sane = (p) => (p > 1000 ? p : null);
        return firstOk([
            ['gold-api.com', async () => sane((await getJson('https://api.gold-api.com/price/XAU')).price)],
            ['goldprice.org', async () => sane(parseFloat((await getJson('https://data-asg.goldprice.org/dbXRates/USD')).items[0].xauPrice))],
            ['CoinGecko PAXG', async () => sane((await getJson('https://api.coingecko.com/api/v3/simple/price?ids=pax-gold&vs_currencies=usd'))['pax-gold'].usd)]
        ]);
    },

    fetchSilver() {
        return firstOk([
            ['gold-api.com', async () => { const p = (await getJson('https://api.gold-api.com/price/XAG')).price; return p > 5 ? p : null; }]
        ]);
    },

    /** 금·은·환율을 병렬 조회해 GoldStore 에 반영. 반환: { updatedItems, errors } */
    async syncAllLiveData() {
        const [krw, gold, silver] = await Promise.all([this.fetchUsdKrw(), this.fetchGold(), this.fetchSilver()]);
        const prev = GoldStore.getLive() || {};
        const next = { ...prev, at: new Date().toISOString() };
        const updatedItems = [], errors = [];

        if (krw) { next.usdkrw = Math.round(krw.value * 100) / 100; updatedItems.push(`원/달러 ${next.usdkrw.toLocaleString()}원 (${krw.source})`); }
        else errors.push('원/달러 환율');
        if (gold) { next.gold = Math.round(gold.value * 100) / 100; updatedItems.push(`국제 금 $${next.gold.toLocaleString()}/oz (${gold.source})`); }
        else errors.push('국제 금 시세');
        if (silver) { next.silver = Math.round(silver.value * 1000) / 1000; updatedItems.push(`국제 은 $${next.silver} (${silver.source})`); }

        if (updatedItems.length) {
            GoldStore.setLive(next);
            this.save(next);
        }
        return { updatedItems, errors };
    },

    save(live) {
        try { localStorage.setItem(this.STORAGE_KEY, JSON.stringify(live)); } catch (e) { /* 저장 불가 환경 무시 */ }
    },

    /** 저장된 실시간 값이 봇 데이터보다 새로우면 복원. 복원했으면 true */
    restore() {
        try {
            localStorage.removeItem('gold_matrix_live_data'); // 구버전 키 정리
            const raw = localStorage.getItem(this.STORAGE_KEY);
            if (!raw) return false;
            const saved = JSON.parse(raw);
            const botAt = Date.parse((window.GOLD_LATEST && GOLD_LATEST.spot && GOLD_LATEST.spot.asOf) || 0) || 0;
            if (!saved.at || Date.parse(saved.at) <= botAt) {
                localStorage.removeItem(this.STORAGE_KEY);
                return false;
            }
            GoldStore.setLive(saved);
            return true;
        } catch (e) {
            return false;
        }
    }
};

if (typeof window !== 'undefined') window.GoldApiService = GoldApiService;
if (typeof module !== 'undefined' && module.exports) module.exports = GoldApiService;
