/**
 * 「信不會寄錯人」的行為檢查：真的跑 send-email-v2（假的資料庫與 Gmail）、真的跑後台頁面並按按鈕。
 * 不連任何遠端、不寄任何信。CHECK_ROOT 可指向另一份原始碼（用來確認修之前會壞）。
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = import.meta.dirname;
const root = resolve(process.env.CHECK_ROOT ?? join(here, '..'));
const work = mkdtempSync(join(tmpdir(), 'mail-recipients-'));
const mini = join(here, 'lib-mini-react.mjs');

const exportNames = (file) => [...readFileSync(file, 'utf8').matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)].map((match) => match[1]);
const virtual = {
  router: `import { useRef } from 'react';
    export const useSearchParams = () => [globalThis.__route.params];
    export const useLocation = () => globalThis.__route;
    export const Link = 'a';`,
  icons: `const Icon = () => null; export { Icon as Paperclip, Icon as RefreshCw, Icon as Save, Icon as Send };`,
  field: `export const TextInput = 'field'; export const Textarea = 'field'; export const Select = 'field';`,
  button: `export const WarmButton = 'button';`,
  roster: `export const SessionRosterPanel = () => null;`,
  supabaseClient: `export const supabase = new Proxy({}, { get: (_, name) => globalThis.__supabase[name] }); export const isSupabaseReady = true;`,
  supabaseJs: `export const createClient = () => globalThis.__supabase;`,
};
let counter = 0;
async function load(entry, { stubApi = true, fakeReact = true } = {}) {
  const outfile = join(work, `bundle-${counter += 1}.mjs`);
  const plugin = {
    name: 'stubs',
    setup(b) {
      const to = (name) => ({ path: name, namespace: 'stub' });
      if (fakeReact) b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, () => ({ path: mini, external: false }));
      b.onResolve({ filter: /^react-router-dom$/ }, () => to('router'));
      b.onResolve({ filter: /^lucide-react$/ }, () => to('icons'));
      b.onResolve({ filter: /FormField$/ }, () => to('field'));
      b.onResolve({ filter: /WarmButton$/ }, () => to('button'));
      b.onResolve({ filter: /SessionRosterDrawer$/ }, () => to('roster'));
      b.onResolve({ filter: /supabase$/ }, () => to('supabaseClient'));
      b.onResolve({ filter: /^npm:@supabase\/supabase-js/ }, () => to('supabaseJs'));
      if (stubApi) b.onResolve({ filter: /^@\/lib\/api$|(^|\/)api$/ }, (args) => {
        const file = args.path === '@/lib/api' ? join(root, 'src/lib/api.ts') : join(root, 'src/admin/operations/api.ts');
        return { path: file, namespace: 'api' };
      });
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: virtual[args.path], loader: 'js', resolveDir: here }));
      b.onLoad({ filter: /.*/, namespace: 'api' }, (args) => ({ contents: exportNames(args.path).map((name) => `export const ${name} = (...args) => globalThis.__api.${name}(...args);`).join('\n'), loader: 'js' }));
    },
  };
  await build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile,
    jsx: 'automatic', plugins: [plugin], tsconfig: join(root, 'tsconfig.app.json'), loader: { '.css': 'empty' }, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/ADHD-Website/"' },
  });
  return import(pathToFileURL(outfile).href);
}

let passed = 0; const failures = [];
async function check(name, run) {
  try { await run(); passed += 1; } catch (err) { failures.push(`${name}\n    ${String(err?.message ?? err).split('\n').slice(0, 4).join('\n    ')}`); }
}

/* ------------------------------ 假資料庫 ------------------------------ */
function fakeDb(tables, writes = []) {
  const from = (table) => {
    let rows = [...(tables[table] ?? [])]; let write;
    const query = {
      select: () => query, order: () => query, limit: () => query, is: () => query,
      eq: (column, value) => { rows = rows.filter((row) => !(column in row) || row[column] === value); return query; },
      in: (column, values) => { rows = rows.filter((row) => values.includes(row[column])); return query; },
      insert: (value) => { write = { table, kind: 'insert', value }; writes.push(write); return query; },
      update: (value) => { writes.push({ table, kind: 'update', value }); return query; },
      upsert: (value) => { writes.push({ table, kind: 'upsert', value }); return query; },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      single: async () => ({ data: write ? { id: 'new-row' } : rows[0] ?? null, error: null }),
      then: (ok, no) => Promise.resolve({ data: rows, error: null }).then(ok, no),
    };
    return query;
  };
  return { from, auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) } };
}

/* ------------------------------ send-email-v2 ------------------------------ */
const SITE = 'https://jin40225-boop.github.io';
let handler;
globalThis.Deno = { env: { get: (name) => (name === 'PUBLIC_SITE_URL' ? SITE : 'x') }, serve: (fn) => { handler = fn; } };
await load(`import './supabase/functions/send-email-v2/index.ts';`, { stubApi: false, fakeReact: false });

async function send(body, { sandbox = false, contacts, registrations } = {}) {
  const writes = []; const mails = [];
  globalThis.__supabase = fakeDb({
    profiles: [{ is_system_owner: true }],
    app_settings: [{ mail_sandbox: sandbox, sandbox_recipient: 'box@example.com', follow_up_days: 3 }],
    registrations: registrations ?? [{ id: 'r1', project_id: 'p', email: 'Parent@Example.com', contact_id: 'c1', thread_id: null, session_ids: ['s1'] }],
    contacts: contacts ?? [{ id: 'c1', display_name: '甲', primary_email: 'old@example.com', no_bulk_email: false }],
  }, writes);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
    const raw = Buffer.from(JSON.parse(init.body).raw, 'base64url').toString('utf8');
    mails.push(/^To: (.*)$/m.exec(raw)[1].trim());
    return new Response(JSON.stringify({ id: `m${mails.length}`, threadId: 't' }));
  };
  try {
    const response = await handler(new Request('https://fn.test', { method: 'POST', headers: { Origin: SITE, Authorization: 'Bearer x' }, body: JSON.stringify(body) }));
    return { status: response.status, data: await response.json(), mails, writes };
  } finally { globalThis.fetch = realFetch; }
}
const letter = { subject: '行前通知', body: '您好，行前通知如下。' };
const one = { registrationId: 'r1', ...letter, attachConfirmButtons: false };

await check('1 畫面上的收件信箱和實際不同：409、不寄', async () => {
  const result = await send({ ...one, expectedTo: 'other@example.com' });
  assert.equal(result.status, 409); assert.equal(result.mails.length, 0); assert.match(result.data.error, /重新整理/);
});
await check('1 沙盒也擋對不上的收件人', async () => {
  const result = await send({ ...one, expectedTo: 'other@example.com' }, { sandbox: true });
  assert.equal(result.status, 409); assert.equal(result.mails.length, 0);
});
await check('1 去空白、不分大小寫算同一個；舊分頁沒帶照寄；沙盒只寄測試信箱', async () => {
  for (const body of [{ ...one, expectedTo: ' parent@example.com ' }, one]) {
    const result = await send(body);
    assert.equal(result.status, 200); assert.deepEqual(result.mails, ['Parent@Example.com']);
  }
  const sandbox = await send({ ...one, expectedTo: 'parent@example.com' }, { sandbox: true });
  assert.deepEqual(sandbox.mails, ['box@example.com']);
});
const BLANKS = ['時間：＿＿＿＿', '地點＿＿', '（｛時段｝）', '落單的｛', '請於 {期限} 前回覆', '（{原因：本月名額已滿／本次服務形式暫時無法妥善回應您的需求}）', '{{姓名}} 您好'];
await check('3 沒填的空格：單封與群發、主旨與內文都擋', async () => {
  for (const blank of BLANKS) {
    for (const body of [{ ...one, body: blank }, { ...one, subject: blank }, { contactIds: ['c1'], ...letter, body: blank }, { contactIds: ['c1'], ...letter, subject: blank }]) {
      const result = await send(body);
      assert.equal(result.status, 409, `${blank} 應該被擋`); assert.equal(result.mails.length, 0);
    }
  }
});
await check('3 一般信不誤擋', async () => {
  for (const body of [
    '請看 https://example.com/a_b?x={id}，電話 04-2222-3333，一個底線 _ 與 ＿ 都可以。',
    '<style>p { font-family: "微軟正黑體"; }</style><p style="color:red">您好</p>',
    '{"名稱": "資料"} 與 { color: red; /* 紅色 */ }',
    '老師您好：\n・時間：8/16（日） 14:00\n・視訊連結：https://meet.google.com/abc-defg-hij\n敬祝 平安順心',
  ]) {
    const result = await send({ ...one, body });
    assert.equal(result.status, 200, `${body} → ${result.data.error}`);
  }
});
await check('7 沒明講就不附確認按鈕；明確 true 才附', async () => {
  const silent = await send({ registrationId: 'r1', ...letter });
  assert.equal(silent.writes.filter((w) => w.table === 'attendance_confirmations').length, 0);
  const asked = await send({ ...one, attachConfirmButtons: true });
  assert.equal(asked.writes.filter((w) => w.table === 'attendance_confirmations').length, 1);
});
await check('7 候補者就算要求附，也不附確認出席連結；信照寄', async () => {
  const result = await send({ ...one, attachConfirmButtons: true }, { registrations: [{ id: 'r1', project_id: 'p', email: 'Parent@Example.com', contact_id: 'c1', thread_id: null, session_ids: ['s1'], status: 'waitlist' }] });
  assert.equal(result.status, 200); assert.equal(result.mails.length, 1);
  assert.equal(result.writes.filter((w) => w.table === 'attendance_confirmations').length, 0);
});

const listed = (extra = {}) => ({ recipients: [{ contactId: 'c1', registrationId: 'r1', email: 'parent@example.com' }], ...letter, ...extra });
await check('6 群發寄到該筆報名的信箱，紀錄的也是它', async () => {
  const result = await send(listed());
  assert.equal(result.status, 200); assert.deepEqual(result.mails, ['Parent@Example.com']);
  assert.equal(result.writes.find((w) => w.table === 'email_threads').value.counterpart_email, 'Parent@Example.com');
  assert.equal(result.writes.find((w) => w.table === 'email_messages').value.to_email, 'Parent@Example.com');
});
await check('6 名單信箱對不上、報名不是這個人的、不接收群發：整批不寄', async () => {
  const bad = [
    [{ recipients: [{ contactId: 'c1', email: 'old@example.com' }, { contactId: 'c1', registrationId: 'r1', email: 'stale@example.com' }], ...letter }],
    [{ recipients: [{ contactId: 'c2', registrationId: 'r1', email: 'parent@example.com' }], ...letter }, { contacts: [{ id: 'c2', display_name: '乙', primary_email: 'b@example.com' }] }],
    [listed(), { contacts: [{ id: 'c1', display_name: '甲', primary_email: 'old@example.com', no_bulk_email: true }] }],
  ];
  for (const [body, options] of bad) {
    const result = await send(body, options);
    assert.equal(result.status, 409); assert.equal(result.mails.length, 0);
  }
});
await check('6 同一信箱只寄一封；舊分頁只送 contactIds 照舊', async () => {
  const twice = await send({ recipients: [{ contactId: 'c1', registrationId: 'r1', email: 'parent@example.com' }, { contactId: 'c1', registrationId: 'r1', email: 'PARENT@example.com' }], ...letter });
  assert.equal(twice.mails.length, 1);
  const legacy = await send({ contactIds: ['c1'], ...letter });
  assert.deepEqual(legacy.mails, ['old@example.com']);
});

/* ------------------------------ 共用判斷 ------------------------------ */
const compose = await load(`export * from './src/admin/operations/emailCompose';`);
await check('6 名單：場次來的人用報名信箱（即使也在類群裡），同信箱一封，取消的不算', async () => {
  const contacts = [
    { id: 'c1', displayName: '甲', primaryEmail: 'old@example.com', registrations: [
      { id: 'r1', email: 'new@example.com', sessionIds: ['s1'], status: 'confirmed' },
      { id: 'r2', email: 'New@example.com', sessionIds: ['s1'], status: 'pending' },
      { id: 'r3', email: 'gone@example.com', sessionIds: ['s1'], status: 'cancelled' },
    ] },
  ];
  const includes = compose.sessionRegistrants(contacts, 's1').map((item) => ({ ...item, via: '場次' }));
  const { recipients } = compose.resolveBulkRecipients([{ id: 'g', name: '類群', members: [{ contactId: 'c1' }] }], contacts, { groupIds: ['g'], includeIds: [], excludeIds: [], sessionIncludes: includes });
  assert.deepEqual(recipients.map((item) => [item.email, item.registrationId]), [['new@example.com', 'r1']]);
});

/* ------------------------------ 後台頁面 ------------------------------ */
globalThis.window = { setTimeout, clearTimeout };
globalThis.location = { origin: SITE };
let navigation = 0;
const navigate = (search = '') => { globalThis.__route = { key: `k${navigation += 1}`, search, params: new URLSearchParams(search) }; };
const page = (file) => load(`export { default as Page } from './${file}'; export * as R from ${JSON.stringify(mini.replaceAll('\\', '/'))};`);
const deferred = () => { let release; let fail; const promise = new Promise((ok, no) => { release = ok; fail = no; }); return { promise, release, fail }; };
const helpers = (R) => {
  const button = (label) => R.findAll((node) => node.type === 'button' && R.text(node).includes(label))[0];
  const field = (label) => R.findAll((node) => node.type === 'field' && node.props.label === label)[0];
  const click = async (label) => { const node = button(label); assert.ok(node, `找不到按鈕：${label}`); assert.ok(!node.props.disabled, `按鈕停用：${label}`); node.props.onClick(); await R.settle(); };
  const type = async (label, value) => { const node = field(label); assert.ok(node, `找不到欄位：${label}`); node.props.onChange({ target: { value } }); await R.settle(); };
  const notices = () => R.findAll((node) => String(node.props.className ?? '').startsWith('ops-notice')).map((node) => R.text(node)).join('｜');
  return { button, field, click, type, notices };
};

/* 收件匣 */
const inbox = await page('src/admin/pages/InboxPage.tsx');
const thread = (id, extra) => ({ id, registrationId: `r-${id}`, subject: `主旨${id}`, counterpartEmail: `${id}@from.example`, recipientEmail: `${id}@reg.example`, hasUnread: false, needsReply: false, status: 'open', messages: [], ...extra });
async function openInbox(search, sendImpl) {
  const sent = [];
  globalThis.__api = {
    listInbox: async () => [thread('a'), thread('b', { counterpartEmail: 'B@reg.example' })], getGmailSyncState: async () => null,
    adminListEmailTemplates: async () => [], saveDraft: async () => 'd', markThreadRead: async () => undefined,
    invokeSendEmail: async (input) => { sent.push(input); return sendImpl ? sendImpl(input) : { ok: true }; },
  };
  navigate(search); await inbox.R.mount(inbox.Page);
  return { sent, ...helpers(inbox.R) };
}
const rowButton = (subject) => inbox.R.findAll((node) => node.type === 'button' && String(node.props.className).includes('ops-list-button') && inbox.R.text(node).includes(subject))[0];
const openRow = async (subject) => { rowButton(subject).props.onClick(); await inbox.R.settle(); };
const openTitle = () => inbox.R.text(inbox.R.findAll((node) => node.type === 'h2')[0]);

await check('1 收件匣：收件者是報名信箱、按鈕寫明寄給誰、另一個信箱來信有提示、expectedTo 有送', async () => {
  const ui = await openInbox('');
  assert.equal(ui.field('收件者').props.value, 'a@reg.example');
  assert.match(ui.notices(), /另一個信箱/);
  await ui.type('信件內容', '您好');
  await ui.click('寄出回覆給 a@reg.example');
  assert.equal(ui.sent[0].expectedTo, 'a@reg.example');
  await openRow('主旨b');
  assert.doesNotMatch(ui.notices(), /另一個信箱/);
});
await check('2 收件匣：網址參數只套一次，寄完重載留在目前那一串、訊息還在；再點連結仍有效', async () => {
  const ui = await openInbox('thread=b');
  assert.equal(openTitle(), '主旨b');
  await openRow('主旨a');
  await ui.type('信件內容', '您好');
  await ui.click('寄出回覆');
  assert.equal(openTitle(), '主旨a');
  assert.match(ui.notices(), /已寄給 a@reg\.example/);
  navigate('thread=b'); await inbox.R.refresh();
  assert.equal(openTitle(), '主旨b', '重新導覽（同樣參數）要再套用');
});
await check('8 收件匣：擋寄的訊息在寄出鈕旁', async () => {
  const ui = await openInbox('');
  await ui.type('信件內容', '時間：＿＿＿＿');
  await ui.click('寄出回覆');
  const compose = inbox.R.findAll((node) => node.props.className === 'ops-compose')[0];
  assert.match(inbox.R.text(compose), /沒換成真正內容[\s\S]*＿＿＿＿/); assert.equal(ui.sent.length, 0);
});
await check('4 收件匣：寄送途中換人，訊息寫明寄給誰；失敗也講是哪一封', async () => {
  for (const ok of [true, false]) {
    const gate = deferred();
    const ui = await openInbox('', () => gate.promise);
    await ui.type('信件內容', '您好');
    await ui.click('寄出回覆');
    await openRow('主旨b');
    await ui.type('信件內容', '寫給乙的');
    if (ok) gate.release({ ok: true }); else gate.fail(new Error('GMAIL'));
    await inbox.R.settle();
    assert.equal(ui.field('信件內容').props.value, '寫給乙的');
    assert.match(ui.notices(), ok ? /已寄給 a@reg\.example/ : /寄給 a@reg\.example 沒有成功/);
  }
});

/* 報名工作台 */
const registrationsPage = await page('src/admin/pages/RegistrationsOperationsPage.tsx');
const session = (extra = {}) => ({ id: 's1', projectId: 'p', title: '場次一', startsAt: '2027-01-10T06:00:00+00:00', endsAt: '2027-01-10T07:00:00+00:00', status: 'open', capacity: 5, bookedCount: 2, meetUrl: 'https://meet.example/old', ...extra });
const person = (id, name) => ({ id: `c-${id}`, displayName: name, primaryEmail: `${id}@main.example`, tags: [], isFavorite: false, registrations: [
  { id: `r-${id}`, projectId: 'p', projectSlug: 'navigator', projectName: '導航', contactId: `c-${id}`, sessionIds: ['s1'], answers: {}, status: 'pending', email: `${id}@reg.example`, priority: 'normal', createdAt: '2026-12-01T00:00:00Z', messages: [] },
] });
async function openRegistrations(search, sendImpl) {
  const sent = []; const patches = []; const world = { sessions: [session()], people: [person('a', '甲'), person('b', '乙')] };
  globalThis.__api = {
    listContacts: async () => structuredClone(world.people), adminListSessions: async () => structuredClone(world.sessions),
    adminListEmailTemplates: async () => [{ id: 't1', name: '行前通知', letterKind: 'notice', subject: '行前通知', body: '時間 {{時段}} 連結 {{Meet連結}}', projectId: 'p' }],
    getAppSettings: async () => ({ followUpDays: 3 }), adminListFormSchemas: async () => [], adminListProjects: async () => [], listNotes: async () => [],
    markThreadRead: async () => undefined,
    updateRegistrationAdministration: async (id, patch) => { patches.push([id, patch]); if (patch.finalSlotAt !== undefined) world.people.flatMap((p) => p.registrations).find((r) => r.id === id).finalSlotAt = patch.finalSlotAt; },
    invokeSendEmail: async (input) => { sent.push(input); return sendImpl ? sendImpl(input) : { ok: true }; },
  };
  navigate(search); await registrationsPage.R.mount(registrationsPage.Page);
  const { R } = registrationsPage;
  const heading = () => { const head = R.findAll((node) => node.props.className === 'ops-drawer-head')[0]; return head ? R.text(R.findAll((node) => node.type === 'h2', [head])) : ''; };
  const openPerson = async (name) => {
    const table = R.findAll((node) => node.props.className === 'ops-cell-name' && R.text(node).startsWith(name))[0];
    assert.ok(table, `表格裡找不到 ${name}`); table.props.onClick(); await R.settle();
  };
  return { sent, patches, world, heading, openPerson, ...helpers(R) };
}
await check('2 報名台：網址參數只套一次，寄完留在目前那一筆、訊息還在', async () => {
  const ui = await openRegistrations('registration=r-a');
  assert.equal(ui.heading(), '甲');
  await ui.openPerson('乙');
  await ui.type('主旨', '通知'); await ui.type('內容', '您好');
  await ui.click('寄給 乙');
  assert.equal(ui.sent[0].expectedTo, 'b@reg.example');
  assert.equal(ui.heading(), '乙');
  assert.match(ui.notices(), /已寄給 乙/);
});
await check('4 報名台：寄送途中換人，不清新對象的信稿，訊息寫明寄給誰', async () => {
  const gate = deferred();
  const ui = await openRegistrations('', () => gate.promise);
  await ui.openPerson('甲');
  await ui.type('主旨', '給甲'); await ui.type('內容', '甲您好');
  await ui.click('寄給 甲');
  await ui.openPerson('乙');
  await ui.type('主旨', '給乙'); await ui.type('內容', '乙您好');
  gate.release({ ok: true }); await registrationsPage.R.settle();
  assert.equal(ui.field('內容').props.value, '乙您好');
  assert.match(ui.notices(), /已寄給 甲/);
});
await check('5＋9 改最終確定時段要按「確定改」；改了之後舊信稿不能寄、重新載入後可以', async () => {
  const ui = await openRegistrations('');
  await ui.openPerson('甲');
  await ui.type('範本', 't1');
  assert.match(ui.field('內容').props.value, /meet\.example\/old/);
  const slot = registrationsPage.R.findAll((node) => node.type === 'field' && node.props.type === 'datetime-local' && node.props.label === '')[0];
  slot.props.onChange({ target: { value: '2027-01-12T10:00' } }); await registrationsPage.R.settle();
  assert.equal(ui.patches.length, 0, '還沒確認不可寫入');
  await ui.click('確定改');
  assert.equal(ui.patches.length, 1);
  assert.match(ui.notices(), /場次或時段改過了/);
  assert.equal(ui.button('寄給 甲').props.disabled, true);
  await ui.click('重新載入範本');
  assert.doesNotMatch(ui.notices(), /場次或時段改過了/);
  await ui.click('寄給 甲');
  assert.match(ui.sent[0].body, /1\/12/);
});
await check('9 表格格內改最終確定時段也要確認', async () => {
  const ui = await openRegistrations('');
  const cell = () => registrationsPage.R.findAll((node) => node.props.className === 'ops-cell-datetime')[0];
  cell().props.onChange({ target: { value: '2027-01-12T10:00' } }); await registrationsPage.R.settle();
  assert.equal(ui.patches.length, 0);
  await ui.click('不改'); assert.equal(cell().props.value, '');
  cell().props.onChange({ target: { value: '2027-01-12T10:00' } }); await registrationsPage.R.settle();
  await ui.click('確定改'); assert.equal(ui.patches.length, 1);
});

/* 群發 */
const documents = await page('src/admin/pages/DocumentsPage.tsx');
await check('5＋6 群發：名單列出實際信箱並照它送出；換場次後舊內文不能寄', async () => {
  const sent = [];
  globalThis.__api = {
    adminListSessions: async () => [session(), session({ id: 's2', title: '場次二', meetUrl: 'https://meet.example/two' })], adminListProjects: async () => [],
    listContactGroups: async () => [], listGeneratedDocuments: async () => [], listContacts: async () => [{ ...person('a', '甲'), registrations: [{ ...person('a', '甲').registrations[0], sessionIds: ['s1', 's2'] }] }],
    adminListEmailTemplates: async () => [{ id: 't1', name: '行前', subject: '行前', body: '{{時段}} {{Meet連結}}' }],
    invokeBulkEmail: async (input) => { sent.push(input); return { ok: true, sent: 1, failed: [] }; },
  };
  navigate(''); await documents.R.mount(documents.Page);
  const ui = helpers(documents.R);
  const pickSession = (id) => ui.type('依場次選收件人（該場全部報名者）', id);
  await pickSession('s1');
  assert.match(documents.R.text(), /a@reg\.example/); assert.doesNotMatch(documents.R.text(documents.R.findAll((n) => n.props.className === 'ops-member-chip')), /a@main/);
  await ui.type('範本', 't1');
  await pickSession('s2');
  assert.match(ui.notices(), /舊場次/); assert.equal(ui.button('預覽名單並寄出').props.disabled, true);
  await ui.click('重新載入範本');
  assert.match(ui.field('內容').props.value, /meet\.example\/two/);
  await ui.click('預覽名單並寄出'); await ui.click('確認寄給這 1 人');
  assert.deepEqual(sent[0].recipients, [{ contactId: 'c-a', registrationId: 'r-a', email: 'a@reg.example' }]);
});

/* 資料層與寄信函式呼叫端 */
const api = await load(`export * from './src/admin/operations/api';`, { stubApi: false });
await check('1 收件匣資料帶出綁定報名的信箱', async () => {
  globalThis.__supabase = fakeDb({
    email_threads: [{ id: 't', registration_id: 'r1', subject: 's', counterpart_email: 'x@from.example', email_messages: [] }],
    registrations: [{ id: 'r1', email: 'a@reg.example' }],
  });
  assert.equal((await api.listInbox())[0].recipientEmail, 'a@reg.example');
});
await check('11 邀請：開關開著、舊函式真的寄了要報錯；既有帳號不誤報', async () => {
  const run = async (data) => {
    globalThis.__supabase = { ...fakeDb({ app_settings: [{ mail_sandbox: true }] }), functions: { invoke: async () => ({ data, error: null }) } };
    return api.inviteTeamMember('p', 'new@example.com', 'admin_collab');
  };
  await assert.rejects(run({ ok: true, invited: true, userId: 'u' }), /寄給真正的收件人/);
  assert.equal((await run({ ok: true, invited: false, userId: 'u' })).invited, false);
});

/* 文字 */
await check('8 完成頁與說明文件', async () => {
  const { submittedMessage } = await load(`export * from './src/lib/submittedMessage';`);
  assert.match(submittedMessage('peer-group').lines.join(''), /前一天還沒收到連結，請來信/);
  assert.doesNotMatch(submittedMessage('parent').title, /這個時段/);
  assert.doesNotMatch(readFileSync(join(root, 'src/routes/RegisterPage.tsx'), 'utf8'), /沒看到信時/);
  const deploy = readFileSync(join(root, 'DEPLOY.md'), 'utf8');
  for (const needle of ['第一期的工作夾', '只能有 `20261223000051` 與 `20261223000053`', '第一封只能寄給自己', 'functions deploy gmail-sync', '--include-all']) assert.ok(deploy.includes(needle), needle);
});

rmSync(work, { recursive: true, force: true });
if (failures.length) { console.error(`${failures.length} 項沒過（過了 ${passed} 項）：\n- ${failures.join('\n- ')}`); process.exit(1); }
console.log(`Mail recipient checks passed (${passed}).`);
process.exit(0);
