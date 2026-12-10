/**
 * scoringEngine.js — 규칙 표(js/scoringRules.js)로 지표를 채점하고 종합 점수를 낸다.
 *
 * 지표 점수: −2 ~ +2 (규칙 구간)
 * 카테고리 점수: 채점 가능한 지표 평균 × 50 → −100 ~ +100
 * 종합 점수: 가중치 > 0 이고 채점 가능한 지표가 하나 이상인 카테고리의 가중 평균 (가중치 재정규화)
 */

const GoldScoringEngine = (function () {
    const root = typeof window !== 'undefined' ? window : globalThis;
    const RULES = () => root.GOLD_RULES;

    const SIGNAL_TEXT = {
        STRONG_BUY: {
            badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', color: '#0aac23', arrow: '▲▲',
            summary: '자동 채점 지표 대부분이 금에 우호적인 구간입니다.',
            recommendation: '목표 비중까지 분할 매수를 고려할 수 있는 환경입니다. 단기 급등 구간에서는 매수 시점을 나누세요.'
        },
        BUY: {
            badgeClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40', color: '#00a888', arrow: '▲',
            summary: '우호적인 지표가 비우호적인 지표보다 많습니다.',
            recommendation: '조정 시 나누어 매수하는 방식(DCA)이 무난한 구간입니다.'
        },
        HOLD: {
            badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40', color: '#d28e05', arrow: '■',
            summary: '우호 요인과 부담 요인이 비슷하게 맞서 있습니다.',
            recommendation: '기존 비중을 유지하며 주요 발표(FOMC·CPI·고용)를 확인하는 구간입니다.'
        },
        SELL: {
            badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40', color: '#e76624', arrow: '▼',
            summary: '금에 부담이 되는 지표가 우세합니다.',
            recommendation: '신규 매수는 미루고, 목표 비중을 넘는 부분은 나누어 줄이는 것을 검토할 구간입니다.'
        },
        STRONG_SELL: {
            badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40', color: '#dc3c3d', arrow: '▼▼',
            summary: '자동 채점 지표 대부분이 금에 비우호적인 구간입니다.',
            recommendation: '비중 축소와 위험 관리를 우선하는 구간입니다.'
        }
    };

    /** 규칙 구간으로 −2 ~ +2 점수 계산. 채점 불가면 null */
    function scoreMetric(rule, metric) {
        if (!rule || rule.type === 'none' || metric === null || metric === undefined || !Number.isFinite(metric)) return null;
        let i = 0;
        while (i < rule.cuts.length && metric >= rule.cuts[i]) i++;
        return rule.scores[i];
    }

    function classify(score) {
        const band = RULES().signalBands.find(b => score >= b.min) || RULES().signalBands[RULES().signalBands.length - 1];
        return { type: band.type, korean: band.label, allocation: band.allocation, ...SIGNAL_TEXT[band.type] };
    }

    /**
     * @param records  dataStore.build().records
     * @param weights  { categoryId: 가중치 }
     */
    function evaluate(records, weights) {
        const cats = {};
        records.forEach(r => {
            const c = cats[r.categoryId] || (cats[r.categoryId] = { id: r.categoryId, sum: 0, count: 0, total: 0 });
            c.total++;
            if (r.scorable) { c.sum += r.score; c.count++; }
        });

        let wSum = 0;
        const categoryScores = {};
        Object.values(cats).forEach(c => {
            const w = weights[c.id] || 0;
            const score = c.count ? Math.round(c.sum / c.count * 50) : null;
            categoryScores[c.id] = { id: c.id, score, scored: c.count, total: c.total, weight: w };
            if (w > 0 && score !== null) wSum += w;
        });

        let final = 0;
        const contributions = [];
        records.forEach(r => {
            const c = categoryScores[r.categoryId];
            let contribution = null;
            if (r.scorable && c.weight > 0 && wSum > 0) {
                contribution = r.score * 50 / c.scored * c.weight / wSum;
                final += contribution;
            }
            contributions.push({ id: r.id, categoryId: r.categoryId, score: r.scorable ? r.score : null, contribution });
        });
        const finalScore = Math.round(final);

        const scoredRecs = records.filter(r => r.scorable);
        const bullishDrivers = scoredRecs.filter(r => r.score > 0)
            .sort((a, b) => b.score - a.score || (weights[b.categoryId] || 0) - (weights[a.categoryId] || 0)).slice(0, 4);
        const bearishRisks = scoredRecs.filter(r => r.score < 0)
            .sort((a, b) => a.score - b.score || (weights[b.categoryId] || 0) - (weights[a.categoryId] || 0)).slice(0, 4);

        return {
            finalScore,
            signal: classify(finalScore),
            categoryScores,
            contributions,
            bullishDrivers,
            bearishRisks,
            coverage: { scored: scoredRecs.length, total: records.filter(r => r.rule && r.rule.type !== 'none').length }
        };
    }

    return { scoreMetric, classify, evaluate, SIGNAL_TEXT };
})();

if (typeof window !== 'undefined') window.GoldScoringEngine = GoldScoringEngine;
if (typeof module !== 'undefined' && module.exports) module.exports = GoldScoringEngine;
