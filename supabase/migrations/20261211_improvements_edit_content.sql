-- 改进建议：允许管理员修正写错的正文（1211-01 本次需求：卡片里逐条「编辑」）。
-- 只加 content 一列的 update 权限；status / archived_at 之外的列仍不可改，
-- RLS 仍限定 member_role() = 'admin'，员工与只读成员读写照旧被拒。
-- 在 Supabase → SQL Editor 整段执行一次即可；重复执行不报错，也不动既有数据。
grant update(content) on public.improvements to authenticated;
