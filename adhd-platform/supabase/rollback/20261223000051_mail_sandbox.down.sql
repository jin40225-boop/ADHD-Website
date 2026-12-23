-- 回復 20261223000051_mail_sandbox。
--
-- ⚠ 要先把寄信函式退回舊版再執行：新版函式讀不到這兩個欄位會拒絕寄所有的信。

create or replace function public.log_app_settings_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.follow_up_days is distinct from old.follow_up_days then
    insert into public.audit_log (action, actor_id, target_type, target_id, result, detail)
    values ('app_settings_change', auth.uid(), 'app_settings', 'global', 'success',
      jsonb_build_object('follow_up_days', jsonb_build_array(old.follow_up_days, new.follow_up_days))::text);
  end if;
  return new;
end;
$$;

alter table public.app_settings drop constraint if exists app_settings_sandbox_needs_recipient;
alter table public.app_settings
  drop column if exists mail_sandbox,
  drop column if exists sandbox_recipient;
