#!/usr/bin/env node
/**
 * Node 테스트 실행기 (CI): node tests/run.js
 * 브라우저와 같은 순서로 파일을 읽어 전역에 올린 뒤 tests/scoring.spec.js 를 실행한다.
 */
const path = require('path');
const fs = require('fs');
const r = (p) => path.join(__dirname, '..', p);

globalThis.GOLD_DEFS = require(r('js/indicatorDefs.js'));
globalThis.GOLD_RULES = require(r('js/scoringRules.js'));
globalThis.GOLD_MANUAL = require(r('data/manual_inputs.js'));
if (fs.existsSync(r('data/latest.js'))) require(r('data/latest.js'));    // GOLD_LATEST 를 globalThis 에 설정
if (fs.existsSync(r('data/history.js'))) require(r('data/history.js'));  // GOLD_HISTORY
globalThis.GoldScoringEngine = require(r('js/scoringEngine.js'));
globalThis.GoldStore = require(r('js/dataStore.js'));
globalThis.GoldDomestic = require(r('js/domestic.js'));

const { runGoldTests } = require('./scoring.spec.js');
const out = runGoldTests();
out.results.forEach(t => console.log(`${t.ok ? '✓' : '✗'} ${t.name}${t.ok ? '' : '\n    → ' + t.error}`));
console.log(`\n${out.passed} passed, ${out.failed} failed`);
process.exit(out.failed ? 1 : 0);
