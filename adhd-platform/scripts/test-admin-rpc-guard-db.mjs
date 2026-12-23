// 後台函式的身分守門：沒登入、不是成員都要被擋；系統負責人與專案管理者照常能用。
// 離線 PGlite，不連任何遠端資料庫。
//   在專案以外的資料夾 npm install @electric-sql/pglite@0.2.17，再用
//   PGLITE_PATH=<那個資料夾> node scripts/test-admin-rpc-guard-db.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(process.env.PGLITE_PATH ?? '', 'node_modules/@electric-sql/pglite/dist/index.js');
if (!process.env.PGLITE_PATH || !existsSync(entry)) { console.error('✗ 找不到 PGlite，請先設定 PGLITE_PATH。'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(entry).href);
const FIX = '20261223000053_admin_rpc_identity_guard';
// 範本內容會逐字比對，工作樹若是 CRLF 要先轉回 LF。
const read = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; grant usage on schema auth to public;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now());
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;`);
const migrations = readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql') && !f.startsWith(FIX)).sort();
for (const f of migrations) {
  const sql = read(join(root, 'supabase/migrations', f));
  try { await db.exec(sql); } catch {
    try { await db.exec('rollback'); } catch { /* 沒有開著的交易 */ }
    // 空資料庫必然不符「資料筆數」斷言，只把 do 區塊裡的 raise 降級，函式本體不動。
    await db.exec(sql.replace(/\bdo \$\$[\s\S]*?\bend \$\$;/gi, (b) => b.replace(/raise exception/gi, 'raise notice')));
  }
}

const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const [owner, manager, outsider] = [id(1), id(2), id(3)];
for (const u of [owner, manager, outsider]) {
  await db.query('insert into auth.users(id, email) values ($1, $2)', [u, `${u}@example.com`]);
  await db.query('insert into public.profiles(id, email, display_name) values ($1, $2, $3) on conflict (id) do nothing', [u, `${u}@example.com`, '測試帳號']);
}
await db.query('update public.profiles set is_system_owner = (id = $1) where id = any($2)', [owner, [owner, manager, outsider]]);
const project = (await db.query(`select id from public.projects where slug = 'peer-group'`)).rows[0].id;
await db.query(`insert into public.project_members(project_id, user_id, role) values ($1, $2, 'admin_collab')`, [project, manager]);
const session = (await db.query(`insert into public.sessions(project_id, title, starts_at, ends_at, capacity, status) values ($1, '測試場', now() + interval '3 days', now() + interval '3 days 2 hours', 5, 'open') returning id`, [project])).rows[0].id;
const reg = (await db.query(`insert into public.registrations(project_id, answers, email, status, session_ids) values ($1, '{}'::jsonb, 'a@example.com', 'pending', array[$2::uuid]) returning id`, [project, session])).rows[0].id;

const status = async () => (await db.query('select status from public.registrations where id = $1', [reg])).rows[0].status;
async function call(role, uid, sql, args) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { await db.query(sql, args); return 'ok'; } catch (e) { return e.message; } finally { await db.exec('reset role'); }
}
const setTo = (role, uid, to) => call(role, uid, 'select public.admin_transition_registration($1, $2)', [reg, to]);
const move = (role, uid) => call(role, uid, 'select public.admin_move_registration_sessions($1, array[$2::uuid])', [reg, session]);

let n = 0;
const ok = (name, cond, got) => { assert.ok(cond, `${name}（實際：${got}）`); n += 1; console.log(`  ✓ ${name}`); };

let r = await setTo('anon', null, 'reviewing');
ok('修之前：沒登入真的改得動（守門測得到壞的）', r === 'ok' && await status() === 'reviewing', r);
r = await setTo('authenticated', outsider, 'pending');
ok('修之前：登入但不是成員也改得動', r === 'ok' && await status() === 'pending', r);

const fix = read(join(root, 'supabase/migrations', `${FIX}.sql`));
await db.exec(fix); await db.exec(fix);
for (const [who, role, uid, code] of [['沒登入', 'anon', null, 'permission denied'], ['不是成員', 'authenticated', outsider, 'FORBIDDEN'], ['登入身分是空的', 'authenticated', null, 'FORBIDDEN']]) {
  r = await setTo(role, uid, 'cancelled'); ok(`修之後：${who}改狀態被擋`, r.includes(code) && await status() === 'pending', r);
  r = await move(role, uid); ok(`修之後：${who}換場次被擋`, r.includes(code), r);
}
r = await call('anon', null, `select public.admin_create_case_from_registration($1, 'x', 'x', null)`, [reg]);
ok('修之後：沒登入不能建個案', r.includes('permission denied'), r);
r = await setTo('authenticated', manager, 'reviewing'); ok('專案管理者照常改狀態', r === 'ok' && await status() === 'reviewing', r);
r = await move('authenticated', manager); ok('專案管理者照常換場次', r === 'ok', r);
r = await setTo('authenticated', owner, 'confirmed'); ok('系統負責人照常改狀態', r === 'ok' && await status() === 'confirmed', r);

await db.exec(read(join(root, 'supabase/rollbacks', `${FIX}.rollback.sql`)));
r = await setTo('authenticated', manager, 'pending'); ok('回復檔可執行，管理者仍能用', r === 'ok', r);
await db.exec(fix);
r = await setTo('anon', null, 'cancelled'); ok('回復後再套用，仍然擋得住', r.includes('permission denied'), r);
console.log(`通過 ${n} 項`);
