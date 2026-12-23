/**
 * 場次階段判斷的行為測試。
 *
 * 做法同 check-mail-state.mjs：直接載入畫面用的同一份 .ts（Node 24 原生支援去型別後執行），
 * 不另寫 JS 複本。
 */
import { nextSessionStatus, sessionPhase } from '../src/lib/sessionPhase.ts';

let passed = 0;
const equal = (name, actual, expected) => {
  if (actual !== expected) throw new Error(`FAIL: ${name}\n  expected ${expected}, got ${actual}`);
  passed += 1;
};

const NOW = new Date('2026-09-15T12:00:00+08:00');
const session = (startsAt, endsAt, extra = {}) => ({ startsAt, endsAt, status: 'open', ...extra });
const slot = (startsAt, endsAt) => ({ label: '時段', startsAt, endsAt });
const phase = (value) => sessionPhase(value, NOW);

const past = ['2026-09-01T09:00:00+08:00', '2026-09-01T10:00:00+08:00'];

equal('還沒開始', phase(session('2026-09-20T09:00:00+08:00', '2026-09-20T10:00:00+08:00')), 'upcoming');
equal('進行中', phase(session('2026-09-15T11:00:00+08:00', '2026-09-15T13:00:00+08:00')), 'ongoing');
equal('已過期', phase(session(...past)), 'needsClosing');
equal('額滿但已過期', phase(session(...past, { status: 'full' })), 'needsClosing');

equal('跨日場次中途', phase(session('2026-09-12T20:00:00+08:00', '2026-09-20T10:00:00+08:00')), 'ongoing');
equal('跨日場次結束後', phase(session('2026-09-12T20:00:00+08:00', '2026-09-14T10:00:00+08:00')), 'needsClosing');

equal('候選時段比 endsAt 晚', phase(session(...past, {
  slotOptions: [slot(...past), slot('2026-09-20T09:00:00+08:00', '2026-09-20T10:00:00+08:00')],
})), 'ongoing');
equal('候選時段也全部過了', phase(session(...past, { slotOptions: [slot(...past)] })), 'needsClosing');
equal('候選時段比 endsAt 早', phase(session('2026-09-10T09:00:00+08:00', '2026-09-20T10:00:00+08:00', { slotOptions: [slot(...past)] })), 'ongoing');

equal('結束剛好等於現在：還不算過期', phase(session('2026-09-15T11:00:00+08:00', '2026-09-15T12:00:00+08:00')), 'ongoing');
equal('開始剛好等於現在', phase(session('2026-09-15T12:00:00+08:00', '2026-09-15T13:00:00+08:00')), 'ongoing');
equal('不同時區寫法視為同一時刻', phase(session(past[0], '2026-09-15T04:00:00Z')), 'ongoing');

equal('結束時間壞掉', phase(session(past[0], '不是日期')), 'ongoing');
equal('結束時間空字串', phase(session(past[0], '')), 'ongoing');
equal('兩個時間都壞掉', phase(session('', '')), 'upcoming');
equal('候選時段日期壞掉', phase(session(...past, { slotOptions: [slot(past[0], 'x')] })), 'ongoing');

equal('已完成（過期）', phase(session(...past, { status: 'done' })), 'closed');
equal('已完成（未來）', phase(session('2026-09-20T09:00:00+08:00', '2026-09-20T10:00:00+08:00', { status: 'done' })), 'closed');
equal('已取消', phase(session(...past, { status: 'cancelled' })), 'closed');
equal('已取消（日期壞掉）', phase(session('', '', { status: 'cancelled' })), 'closed');
equal('未上架且已過期', phase(session(...past, { status: 'closed' })), 'needsClosing');

// 抽屜存檔一定同時帶名額。人選了結案狀態，名額重算不可以把它蓋回「開放中」。
const saved = (status, bookedCount, patch) => nextSessionStatus({ status, bookedCount }, patch);
equal('開放中改已完成（帶名額）', saved('open', 1, { status: 'done', capacity: 1 }), 'done');
equal('額滿改已完成（帶名額）', saved('full', 1, { status: 'done', capacity: 1 }), 'done');
equal('額滿改已取消（帶名額）', saved('full', 1, { status: 'cancelled', capacity: 1 }), 'cancelled');
equal('開放中改未上架（帶名額）', saved('open', 0, { status: 'closed', capacity: 5 }), 'closed');
equal('調高名額：額滿變開放', saved('full', 1, { capacity: 2 }), 'open');
equal('調低名額：開放變額滿', saved('open', 1, { capacity: 1 }), 'full');
equal('未上架改名額：不變', saved('closed', 0, { capacity: 3 }), 'closed');
equal('只切上架', saved('closed', 0, { status: 'open' }), 'open');

console.log(`check-session-phase: ${passed} assertions passed`);
