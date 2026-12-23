/**
 * 寄信沙盒的守門。
 *
 * 兩件事：真的跑 mailGuard（直接載入 Edge Function 用的同一份 .ts，做法同 check-mail-state.mjs），
 * 再掃一次函式原始碼——之後新增的寄信函式若忘了接守門，沙盒開著它照樣寄給真人，畫面上看不出來。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  applySandbox, decideInvite, decideSandbox, readMailSettings, SANDBOX_SUBJECT_PREFIX } from '../supabase/functions/_shared/mailGuard.ts';

let passed = 0;
const check = (name, condition, detail = '') => {
  if (!condition) throw new Error(`FAIL: ${name}\n  ${detail}`);
  passed += 1;
};

const SITE = 'https://jin40225-boop.github.io';
const BOX = 'sandbox@example.com';
const on = { mailSandbox: true, sandboxRecipient: BOX };
const off = { mailSandbox: false, sandboxRecipient: null };

/* a. 設定讀不到 → 拒寄 */
const reader = (result) => ({ from: () => ({ select: () => ({ maybeSingle: async () => result }) }) });
for (const [name, result] of [
  ['查詢錯誤', { data: null, error: { message: 'boom' } }],
  ['沒有那一列', { data: null, error: null }],
  ['沒有欄位', { data: { follow_up_days: 3 }, error: null }],
]) {
  const settings = await readMailSettings(reader(result));
  check(`a ${name}`, settings === null, JSON.stringify(settings));
}
check('a 讀取丟例外', (await readMailSettings({ from: () => { throw new Error('down'); } })) === null);
const read = await readMailSettings(reader({ data: { mail_sandbox: true, sandbox_recipient: BOX }, error: null }));
check('a 正常讀得到', read?.mailSandbox === true && read.sandboxRecipient === BOX, JSON.stringify(read));
check('a 拒寄代碼', decideSandbox(null, SITE).code === 'MAIL_SETTINGS_UNREADABLE');
check('a 邀請同樣拒絕', decideInvite(null, SITE).code === 'MAIL_SETTINGS_UNREADABLE');

/* b. 非正式站或沒有 Origin → 強制沙盒 */
for (const origin of [null, '', 'http://localhost:5173', 'https://evil.example', `${SITE}.evil.example`, 'null']) {
  const gate = decideSandbox({ ...off, sandboxRecipient: BOX }, origin);
  check(`b 強制沙盒 ${origin}`, gate.ok && gate.sandbox && gate.forced && gate.recipient === BOX, JSON.stringify(gate));
}
check('b PUBLIC_SITE_URL 帶路徑只比來源', decideSandbox(off, SITE, `${SITE}/ADHD-Website/`).sandbox === false);
check('b PUBLIC_SITE_URL 換站', decideSandbox(on, SITE, 'https://other.example/').forced === true);
check('b PUBLIC_SITE_URL 壞掉時當測試', decideSandbox(on, SITE, '不是網址').forced === true);
check('b 正式站開著開關不算強制', decideSandbox(on, SITE).forced === false);

/* c. 沙盒但沒有合法信箱 → 拒寄 */
for (const bad of [null, '', '  ', 'abc', 'a@b', 'a@example.com,b@example.com', 'a@example.com\r\nBcc: x@example.com']) {
  for (const [settings, origin] of [[{ mailSandbox: true, sandboxRecipient: bad }, SITE], [{ mailSandbox: false, sandboxRecipient: bad }, null]]) {
    const gate = decideSandbox(settings, origin);
    check(`c 拒寄 ${JSON.stringify(bad)}`, !gate.ok && gate.code === 'MAIL_SANDBOX_NO_RECIPIENT', JSON.stringify(gate));
  }
}

/* d. 沙盒信的樣子 */
const mail = { to: 'parent@example.com', cc: ['cc@example.com'], bcc: ['bcc@example.com'], subject: '行前通知', body: '內文' };
const test = applySandbox(mail, BOX);
check('d 只寄測試信箱', test.to === BOX && test.cc.length === 0 && test.bcc.length === 0, JSON.stringify(test));
check('d 主旨加註', test.subject === '〔測試〕行前通知', test.subject);
check('d 信首列原收件人與副本', test.body.startsWith('原收件人：parent@example.com') && test.body.split('\n')[0].includes('cc@example.com') && test.body.split('\n')[0].includes('bcc@example.com'), test.body);
check('d 原內文保留', test.body.endsWith('\n\n內文'), test.body);
check('d 沒副本就不列', applySandbox({ ...mail, cc: [], bcc: [] }, BOX).body.split('\n')[0] === '原收件人：parent@example.com');

/* e. 正式 */
const live = decideSandbox(off, SITE);
check('e 正式原樣', live.ok && live.sandbox === false, JSON.stringify(live));
check('e 正式可邀請', decideInvite(off, SITE).ok === true);
check('邀請：開關開著擋', decideInvite(on, SITE).code === 'MAIL_SANDBOX_BLOCKS_INVITE');
check('邀請：非正式站擋', decideInvite(off, 'http://localhost:5173').code === 'MAIL_SANDBOX_BLOCKS_INVITE');

/* ---------------- 原始碼掃描 ---------------- */
const SENDS = /gmail\.googleapis\.com[^'"`\s]*\/messages\/send|inviteUserByEmail\s*\(/;
const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
/** 會寄信卻沒接守門＝true。只匯入不呼叫不算接上。 */
export const unguarded = (source) => {
  const code = withoutComments(source);
  if (!SENDS.test(code)) return false;
  return !(/from '\.\.\/_shared\/mailGuard\.ts'/.test(code) && /\bdecide(Sandbox|Invite)\(/.test(code));
};

const bare = "await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {});";
const wired = `import { decideSandbox } from '../_shared/mailGuard.ts';\ndecideSandbox(s, o);\n${bare}`;
check('掃描：沒接守門要擋', unguarded(bare));
check('掃描：邀請沒接守門要擋', unguarded('await admin.auth.admin.inviteUserByEmail(email);'));
check('掃描：只匯入不呼叫要擋', unguarded(`import { decideSandbox } from '../_shared/mailGuard.ts';\n${bare}`));
check('掃描：接了守門要過', !unguarded(wired));
check('掃描：只收信的函式不受限', !unguarded("fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages')"));

const functionsDir = resolve(import.meta.dirname, '..', 'supabase', 'functions');
const senders = [];
for (const file of readdirSync(functionsDir, { recursive: true })) {
  if (!String(file).endsWith('.ts')) continue;
  const source = readFileSync(resolve(functionsDir, String(file)), 'utf8');
  if (SENDS.test(withoutComments(source))) senders.push(String(file));
  check(`掃描 ${file}`, !unguarded(source), '直接寄信或邀請，卻沒有接 _shared/mailGuard.ts');
}
// 測試信留在同一個信箱裡：同步不略過的話，會收回來變成假的信件串，還可能改到報名。
const syncSource = withoutComments(readFileSync(resolve(functionsDir, 'gmail-sync', 'index.ts'), 'utf8'));
check('同步要略過測試信', /includes\(SANDBOX_SUBJECT_PREFIX\)\)\s*return \{ id, inScope: false \}/.test(syncSource));
check('主旨記號與同步用的是同一個', test.subject.startsWith(SANDBOX_SUBJECT_PREFIX));
// 掃不到任何寄信函式代表掃描本身壞了（路徑或寫法變了），不能當作通過。
check('掃描：至少找得到現有四支寄信函式', senders.length >= 4, senders.join(', '));

console.log(`Mail sandbox checks passed (${passed}).`);
