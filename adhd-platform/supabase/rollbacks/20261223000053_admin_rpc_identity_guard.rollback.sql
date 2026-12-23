-- 回復 20261223000053_admin_rpc_identity_guard。
-- ⚠ 回復後，未登入者又能改報名狀態。只有在確認後台因這支而壞掉時才用。

begin;

create or replace function public.project_role(pid uuid, uid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select pm.role from project_members pm
  where pm.project_id = pid and pm.user_id = uid
  limit 1;
$$;

grant execute on function public.admin_transition_registration(uuid, text) to public, anon;
grant execute on function public.admin_move_registration_sessions(uuid, uuid[]) to public, anon;
grant execute on function public.admin_create_case_from_registration(uuid, text, text, uuid) to public, anon;

commit;
