-- 改进建议：管理员在页面右下角随手记，汇总在「数据设置 · 基础设置」。
-- 在 Supabase → SQL Editor 里整段执行一次即可；重复执行不会报错，也不会动到既有数据。
-- 只新增一张表，不修改、不清空任何现有表。

create table if not exists public.improvements (
  id text primary key default gen_random_uuid()::text,
  -- 版块：前端自动识别，形如「行情总览」「数据设置 · 基础设置」
  module text not null check (length(btrim(module)) between 1 and 40),
  -- 定位：总览页带上当前品类 / 规格，结算时知道说的是哪块内容
  context text not null default '' check (length(context) <= 60),
  content text not null check (length(btrim(content)) between 1 and 1200),
  -- open = 待处理；archived = 已复制出去（保留历史，不真删）
  status text not null default 'open' check (status in ('open','archived')),
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists improvements_open on public.improvements(status, created_at desc);

alter table public.improvements enable row level security;
-- 先收掉默认权限，再按列授权：管理员可读、可新增、只能改状态与归档时间。
revoke all on public.improvements from anon, authenticated;
grant select, insert on public.improvements to authenticated;
grant update(status, archived_at) on public.improvements to authenticated;

drop policy if exists improvements_admin_read on public.improvements;
drop policy if exists improvements_admin_add on public.improvements;
drop policy if exists improvements_admin_update on public.improvements;

create policy improvements_admin_read on public.improvements
  for select to authenticated using (public.member_role() = 'admin');

create policy improvements_admin_add on public.improvements
  for insert to authenticated
  with check (public.member_role() = 'admin' and created_by = auth.uid());

create policy improvements_admin_update on public.improvements
  for update to authenticated
  using (public.member_role() = 'admin')
  with check (public.member_role() = 'admin');
