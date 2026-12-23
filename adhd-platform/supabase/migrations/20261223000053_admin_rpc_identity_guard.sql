-- 後台改報名狀態、換場次的函式，沒登入或不是專案成員也呼叫得成功。
--
-- 原因：project_role() 查不到成員時回 null。守門寫的是
--   if not (is_system_owner(...) or project_role(...) in ('owner','admin_collab')) then raise ...
-- false or null 是 null，not null 還是 null，if null 不會進去，等於放行。
-- 這兩支又是 security definer，會回傳整筆報名，所以知道報名編號就能改、也讀得到內容。
--
-- 修兩層：
-- 1. project_role() 查不到就回空字串，不回 null。既有的比對都是「等於某角色」，結果不變；
--    之後任何照同一種寫法的守門也一起修好。
-- 2. 後台函式收回未登入者的執行權。

begin;

create or replace function public.project_role(pid uuid, uid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select pm.role from project_members pm
    where pm.project_id = pid and pm.user_id = uid
    limit 1), '');
$$;

revoke execute on function public.admin_transition_registration(uuid, text) from public, anon;
revoke execute on function public.admin_move_registration_sessions(uuid, uuid[]) from public, anon;
revoke execute on function public.admin_create_case_from_registration(uuid, text, text, uuid) from public, anon;
grant execute on function public.admin_transition_registration(uuid, text) to authenticated, service_role;
grant execute on function public.admin_move_registration_sessions(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.admin_create_case_from_registration(uuid, text, text, uuid) to authenticated, service_role;

commit;
