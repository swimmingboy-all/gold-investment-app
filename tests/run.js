#!/usr/bin/env node
/**
 * Node 테스트 실행기 (CI): node tests/run.js
 * 브라우저와 같은 순서로 파일을 읽어 전역에 올린 뒤 tests/scoring.spec.js 를 실행한다.
 */
require('../scripts/loadModel.js')();

const { runGoldTests } = require('./scoring.spec.js');
const out = runGoldTests();
out.results.forEach(t => console.log(`${t.ok ? '✓' : '✗'} ${t.name}${t.ok ? '' : '\n    → ' + t.error}`));
console.log(`\n${out.passed} passed, ${out.failed} failed`);
process.exit(out.failed ? 1 : 0);
