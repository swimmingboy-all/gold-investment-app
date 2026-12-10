/**
 * Node 에서 브라우저와 같은 순서로 정의·규칙·데이터·엔진을 전역에 올린다.
 * tests/run.js 와 scripts/notify.js 가 공용으로 사용한다.
 */
const path = require('path');
const fs = require('fs');

module.exports = function loadModel() {
    const r = (p) => path.join(__dirname, '..', p);
    globalThis.GOLD_DEFS = require(r('js/indicatorDefs.js'));
    globalThis.GOLD_RULES = require(r('js/scoringRules.js'));
    globalThis.GOLD_MANUAL = require(r('data/manual_inputs.js'));
    if (fs.existsSync(r('data/latest.js'))) require(r('data/latest.js'));   // → globalThis.GOLD_LATEST
    if (fs.existsSync(r('data/history.js'))) require(r('data/history.js')); // → globalThis.GOLD_HISTORY
    globalThis.GoldScoringEngine = require(r('js/scoringEngine.js'));
    globalThis.GoldStore = require(r('js/dataStore.js'));
    globalThis.GoldDomestic = require(r('js/domestic.js'));
    globalThis.GoldAlerts = require(r('js/alerts.js'));
};
