#!/usr/bin/env node
/**
 * notify.js — 변화가 있을 때 텔레그램으로 알림 (GitHub Actions 에서 수집 후 실행)
 *
 *   node scripts/notify.js            변화가 있으면 발송하고 data/alert_state.json 갱신
 *   node scripts/notify.js --dry-run  메시지만 출력 (발송·저장 안 함)
 *   node scripts/notify.js --test     현재 상태로 테스트 메시지 1건 발송 (상태 저장 안 함)
 *
 * 환경변수: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (없으면 출력만 하고 상태는 저장)
 * 설정: config/alerts.json
 * 첫 실행은 기준 상태만 저장하고 변화 알림은 보내지 않는다 (일정 알림은 보냄).
 */
const fs = require('fs');
const path = require('path');
require('./loadModel.js')();

const ROOT = path.join(__dirname, '..');
const STATE_PATH = path.join(ROOT, 'data', 'alert_state.json');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'alerts.json'), 'utf8'));
const args = new Set(process.argv.slice(2));
const DRY = args.has('--dry-run');
const TEST = args.has('--test');

// 한국 날짜 기준 (워크플로는 09:30 KST 실행)
const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

async function sendTelegram(text) {
    const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chat) { console.log('[알림] TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID 없음 — 발송 생략'); return true; }
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) { console.error(`[알림] 텔레그램 발송 실패: HTTP ${res.status} ${body.description || ''}`); return false; }
    console.log('[알림] 텔레그램 발송 완료');
    return true;
}

(async () => {
    const prev = fs.existsSync(STATE_PATH) ? JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')) : null;
    const cur = GoldAlerts.snapshot(cfg, today);
    console.log(`[알림] ${today} 종합 ${cur.score} ${cur.signal} (이전: ${prev ? `${prev.score} ${prev.signal} @ ${prev.date}` : '없음 — 기준 상태 저장'})`);

    if (TEST) {
        const ok = await sendTelegram(GoldAlerts.compose(cur, ['✅ 테스트 메시지입니다. 알림 설정이 정상입니다.'], cfg));
        process.exit(ok ? 0 : 1);
    }

    const { lines, notifiedEvents } = GoldAlerts.diff(prev, cur, cfg, today);
    let sent = true;
    if (lines.length) {
        const text = GoldAlerts.compose(cur, lines, cfg);
        console.log('----- 메시지 -----\n' + text.replace(/<[^>]+>/g, '') + '\n------------------');
        if (!DRY) sent = await sendTelegram(text);
    } else {
        console.log('[알림] 알릴 변화 없음');
    }

    // 발송에 실패하면 상태를 저장하지 않아 다음 실행 때 다시 시도한다
    if (!DRY && sent) {
        const { events, ...state } = cur;
        fs.writeFileSync(STATE_PATH, JSON.stringify({ ...state, notifiedEvents }, null, 2) + '\n');
        console.log('[알림] 상태 저장: data/alert_state.json');
    }
})().catch(e => { console.error('[알림] 오류:', e); process.exit(1); });
