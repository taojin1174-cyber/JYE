-- 20261203_factory_read_channel.sql
-- 工厂资源 · 对外只读通道（给「资源中心」以外的网站/服务用）
--
-- 为什么需要这一层：
--   主站读的是 factory_resources 全表（authenticated 已获授权）。以后第二个网站也要用这份
--   工厂数据，如果它直接读同一张表，就等于把「联系人、电话、地址、统一社会信用代码」
--   一起交出去，且以后表里每加一个内部字段都会自动对外可见。
--   因此固定一个列白名单视图作为对外契约：内部字段永远不出现在这个视图里。
--
-- 安全默认：不给 anon。第二个网站如果要匿名公开读取，必须由人显式执行文件末尾那两行，
--   这一步不能替用户默认打开。
--
-- 不改表结构、不动已有数据、不删列。重复执行安全。

-- ---------- 对外只读视图（18 列白名单） ----------
-- 刻意排除：contact_name、contact_phone、address、credit_code、name_norm、search_text、
--           notes、communication、personnel、rating、source_key、source_sheet。
-- 保留下来的都是「工厂是谁、在哪、能做什么、可信到什么程度」，不含对接人与联系方式。
create or replace view public.factory_public as
select
  id,
  name,
  province,
  city,
  products,
  certifications,
  capacity,
  scale,
  area,
  moq,
  lead_time,
  price_range,
  oem_status,
  data_origin,
  verify_status,
  source_url,
  collected_at,
  last_checked_at
from public.factory_resources;

comment on view public.factory_public is
  '工厂资源对外只读白名单（18 列，不含联系人与信用代码）。字段名与 factory_resources 同名，'
  '导出后可直接映射进另一个网站；第二站请只依赖本视图，不要直连基表。';

-- 视图用 owner 权限执行（security_invoker 默认关闭），因此不会因基表 RLS 而返回空。
-- 行级安全由「grant 给谁」控制，而不是由策略控制——这正是白名单视图的用意。
revoke all on public.factory_public from anon;
revoke all on public.factory_public from authenticated;
grant select on public.factory_public to authenticated;

-- 写权限一律不给：视图不可写，写入只能走 apply_factory_batch（service_role）。

-- ---------- 第二个网站接入时需要人确认的一步 ----------
-- 如果第二站是「不需要登录的公开站」，执行下面两行把它显式开放给匿名读取；
-- 如果第二站有自己的登录或服务端，保持现状即可（用 authenticated 角色读）。
-- 默认关闭是有意为之：公开工厂名录一旦放开就无法收回。
--
--   grant select on public.factory_public to anon;
--
-- 撤销（放开了又后悔，或发现被批量抓取）：
--
--   revoke select on public.factory_public from anon;
