-- 寄信沙盒：測試期間所有信只寄到一個測試信箱。
--
-- 順序：先套這支，再部署寄信函式。函式讀不到這兩個欄位時一律拒寄（刻意的：
-- 分不出「沙盒關著」和「欄位還沒建」時，寄出去的就可能是寄給真人的測試信）。
-- 可重複執行；回復見 supabase/rollbacks/20261223000051_mail_sandbox.rollback.sql。

alter table public.app_settings
  add column if not exists mail_sandbox boolean not null default false,
  add column if not exists sandbox_recipient text;

-- 開著卻沒有收件信箱，等於「以為在測試、實際上全部寄不出去」，資料庫直接擋。
alter table public.app_settings drop constraint if exists app_settings_sandbox_needs_recipient;
alter table public.app_settings add constraint app_settings_sandbox_needs_recipient
  check (not mail_sandbox or nullif(btrim(sandbox_recipient), '') is not null);

-- 沿用同一支稽核函式（trigger 已在 20260804000017 掛好）。
-- 信箱是個資，稽核只記「有設／沒設」；兩邊都是「有設」代表換過信箱。
create or replace function public.log_app_settings_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  changed jsonb := '{}'::jsonb;
begin
  if new.follow_up_days is distinct from old.follow_up_days then
    changed := changed || jsonb_build_object('follow_up_days', jsonb_build_array(old.follow_up_days, new.follow_up_days));
  end if;
  if new.mail_sandbox is distinct from old.mail_sandbox then
    changed := changed || jsonb_build_object('mail_sandbox', jsonb_build_array(old.mail_sandbox, new.mail_sandbox));
  end if;
  if new.sandbox_recipient is distinct from old.sandbox_recipient then
    changed := changed || jsonb_build_object('sandbox_recipient', jsonb_build_array(
      case when nullif(btrim(old.sandbox_recipient), '') is null then '沒設' else '有設' end,
      case when nullif(btrim(new.sandbox_recipient), '') is null then '沒設' else '有設' end));
  end if;
  if changed <> '{}'::jsonb then
    insert into public.audit_log (action, actor_id, target_type, target_id, result, detail)
    values ('app_settings_change', auth.uid(), 'app_settings', 'global', 'success', changed::text);
  end if;
  return new;
end;
$$;
