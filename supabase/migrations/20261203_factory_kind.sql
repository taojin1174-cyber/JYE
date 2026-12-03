-- 20261203_factory_kind.sql
-- 资源中心拆成两个入口：食品工厂 / 包材工厂
--
-- 做法：主表加一列 factory_kind（food / packaging，默认 food），不拆表。
--   两边字段高度重合（名称、地区、地址、联系人、电话、认证、产能、MOQ、交期、报价），
--   拆表会让「找一家供应商」变成跨表联合查询；真正不同的只有品类清单，那在代码里分。
--
-- 只加列、只重建视图与入库函数，不删数据、不改已有列、不动任何行的其他字段。
-- 重复执行安全。执行位置：Supabase Dashboard → SQL Editor。

-- ---------- 1. 加列 ----------
alter table public.factory_resources
  add column if not exists factory_kind text not null default 'food';

-- 只允许两个值。用 DO 块是因为 PostgreSQL 的 add constraint 没有 if not exists。
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.factory_resources'::regclass
       and conname  = 'factory_resources_kind_check'
  ) then
    alter table public.factory_resources
      add constraint factory_resources_kind_check
      check (factory_kind in ('food', 'packaging'));
  end if;
end $$;

create index if not exists idx_factory_kind on public.factory_resources (factory_kind);

comment on column public.factory_resources.factory_kind is
  '工厂类型：food=食品工厂（默认），packaging=包材工厂。2026-12-03 资源中心拆两个入口时新增。';

-- ---------- 2. 对外只读视图：加一列（19 列） ----------
-- 只加 factory_kind，其余白名单与排除项完全不变（仍不含联系人、电话、地址、信用代码）。
-- 新列必须追加在最后：create or replace view 不允许在中间插列（会报
-- "cannot change name of view column"），要插中间就得先 drop，没必要。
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
  last_checked_at,
  factory_kind
from public.factory_resources;

comment on view public.factory_public is
  '工厂资源对外只读白名单（19 列，不含联系人与信用代码）。字段名与 factory_resources 同名，'
  '导出后可直接映射进另一个网站；第二站请只依赖本视图，不要直连基表。';

revoke all on public.factory_public from anon;
revoke all on public.factory_public from authenticated;
grant select on public.factory_public to authenticated;

-- ---------- 3. 入库函数：写入并纠正 factory_kind ----------
-- 与 20261202_factory_dedupe_fix.sql 的版本相比只有两处不同：
--   ① insert 时把候选的 factory_kind 写进去（默认 food）；
--   ② 命中已有记录时，若候选是包材而库里是食品，把类型纠正过来（只改这一列）。
--      包材源的记录不可能同时是食品厂，原样留着会让它在食品列表里多出一条假数据。
create or replace function public.apply_factory_batch(p_batch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_id   bigint;
  v_auto       boolean;
  v_cand       jsonb;
  v_fields     jsonb;
  v_key        text;
  v_val        text;
  v_cur        text;
  v_fid        bigint;
  v_decision   text;
  v_inserted   int := 0;
  v_filled     int := 0;
  v_conflicts  int := 0;
  v_skipped    int := 0;
  v_name_norm  text;
  v_province   text;
  v_city       text;
  v_credit     text;
  v_kind       text;
begin
  insert into collect_batches (batch_id, created_at, pulled_by, file_sha256, rule_version,
                               keywords_json, stats_json, leads_json, status)
  values (p_batch->>'batch_id', coalesce(p_batch->>'created_at',''), 'github-actions',
          coalesce(p_batch->>'file_sha256',''), coalesce(p_batch->>'rule_version',''),
          coalesce(p_batch->>'keywords', '[]'), coalesce(p_batch->>'stats', '{}'),
          coalesce(p_batch->>'leads', '[]'), 'pending_review')
  on conflict (batch_id) do nothing
  returning id into v_batch_id;

  if v_batch_id is null then
    return jsonb_build_object('duplicate', true);
  end if;

  select (value = '1') into v_auto from collect_settings where key = 'new_factory_auto_import';
  v_auto := coalesce(v_auto, true);

  for v_cand in select * from jsonb_array_elements(coalesce(p_batch->'candidates', '[]'::jsonb)) loop
    v_decision  := v_cand->>'decision';
    v_credit    := coalesce(v_cand->>'credit_code','');
    v_name_norm := coalesce(v_cand->>'name_norm','');
    v_province  := coalesce(v_cand->>'province','');
    v_city      := coalesce(v_cand->>'city','');
    v_fid       := nullif(v_cand->>'match_factory_id','')::bigint;
    v_fields    := coalesce(v_cand->'payload', '{}'::jsonb);
    v_kind      := case when coalesce(v_cand->>'factory_kind','') = 'packaging' then 'packaging' else 'food' end;

    -- 排除名单：命中即丢弃，不进审核区，只在统计里计数
    if exists (
      select 1 from factory_exclusions e
      where (v_credit <> '' and e.credit_code = v_credit)
         or (v_name_norm <> '' and e.name_norm = v_name_norm and e.province = v_province
             and (e.city = '' or v_city = '' or e.city = v_city))
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- 事务内二次判重，防并发写入重复工厂
    if v_fid is null and v_credit <> '' then
      select id into v_fid from factory_resources where credit_code = v_credit limit 1;
    end if;
    if v_fid is null and v_name_norm <> '' and v_province <> '' then
      select id into v_fid from factory_resources
       where name_norm = v_name_norm and province = v_province limit 1;
    end if;
    -- 候选缺省份：库中同名记录只有一条时并进去。
    if v_fid is null and v_name_norm <> '' and v_province = '' then
      select min(id) into v_fid from factory_resources
       where name_norm = v_name_norm having count(*) = 1;
    end if;
    -- 候选有省份、库中那条缺省份：同样并进去，后续补空字段时会把省份补上
    if v_fid is null and v_name_norm <> '' and v_province <> '' then
      select min(id) into v_fid from factory_resources
       where name_norm = v_name_norm and coalesce(province, '') = '' having count(*) = 1;
    end if;

    insert into collect_candidates (batch_id, dedupe_key, payload_json, name, name_norm, province, city,
                                    address, credit_code, source_url, decision, match_factory_id,
                                    match_reason, status)
    values (v_batch_id, coalesce(v_cand->>'dedupe_key', v_name_norm), v_fields::text,
            coalesce(v_cand->>'name',''), v_name_norm, v_province, v_city,
            coalesce(v_cand->>'address',''), v_credit, coalesce(v_cand->>'source_url',''),
            v_decision, v_fid, coalesce(v_cand->>'match_reason',''),
            case when v_decision = 'new' and v_auto then 'applied' else 'pending' end);

    if v_decision = 'new' and v_fid is null and v_auto then
      insert into factory_resources (name, province, city, address, credit_code, name_norm,
                                     contact_name, contact_phone, products, certifications, capacity,
                                     source_key, source_sheet, data_origin, verify_status,
                                     source_url, collected_at, last_checked_at, search_text,
                                     factory_kind)
      values (coalesce(v_fields->>'name',''), v_province, v_city, coalesce(v_fields->>'address',''),
              v_credit, v_name_norm, coalesce(v_fields->>'contact_name',''),
              coalesce(v_fields->>'contact_phone',''), coalesce(v_fields->>'products',''),
              coalesce(v_fields->>'certifications',''), coalesce(v_fields->>'capacity',''),
              'web:' || coalesce(nullif(v_credit,''), md5(v_name_norm || v_province || coalesce(v_fields->>'address',''))),
              '网络采集', 'web', 'unverified', coalesce(v_cand->>'source_url',''),
              coalesce(v_fields->>'collected_at',''), coalesce(v_fields->>'collected_at',''),
              concat_ws(' ', coalesce(v_fields->>'name',''), v_province, v_city, coalesce(v_fields->>'products','')),
              v_kind)
      returning id into v_fid;

      insert into collect_change_log (batch_id, factory_id, field, old_value, new_value, action, source_url, actor)
      values (v_batch_id, v_fid, '*', '', coalesce(v_fields->>'name',''), 'create',
              coalesce(v_cand->>'source_url',''), 'github-actions');
      v_inserted := v_inserted + 1;

    elsif v_fid is not null then
      -- 同一家企业被另一类源命中：以候选为准纠正类型，只改这一列。
      if v_kind = 'packaging' then
        update factory_resources set factory_kind = 'packaging'
         where id = v_fid and factory_kind = 'food';
      end if;

      -- 已有工厂：只补空字段；已有内容不同则进待确认，绝不覆盖人工内容
      for v_key, v_val in
        select key, value from jsonb_each_text(v_fields)
        where key in ('province','city','address','credit_code','contact_name','contact_phone',
                      'products','certifications','capacity')
          and value <> ''
      loop
        execute format('select coalesce(%I::text, %L) from factory_resources where id = $1', v_key, '')
          into v_cur using v_fid;
        if v_cur = '' then
          execute format('update factory_resources set %I = $1 where id = $2 and coalesce(%I::text, %L) = %L',
                         v_key, v_key, '', '') using v_val, v_fid;
          insert into collect_change_log (batch_id, factory_id, field, old_value, new_value, action, source_url, actor)
          values (v_batch_id, v_fid, v_key, '', v_val, 'fill',
                  coalesce(v_cand->>'source_url',''), 'github-actions');
          v_filled := v_filled + 1;
        elsif v_cur is distinct from v_val then
          insert into collect_pending_changes (factory_id, field, current_value, proposed_value,
                                               source_url, evidence, collected_at, batch_id, status)
          values (v_fid, v_key, v_cur, v_val, coalesce(v_cand->>'source_url',''),
                  coalesce(v_fields->'evidence'->>v_key, ''), coalesce(v_fields->>'collected_at',''),
                  v_batch_id, 'pending');
          v_conflicts := v_conflicts + 1;
        end if;
      end loop;
    end if;
  end loop;

  update collect_batches
     set status = case when v_inserted + v_filled + v_conflicts > 0 then 'applied' else 'pending_review' end,
         stats_json = coalesce(p_batch->>'stats', '{}')
   where id = v_batch_id;

  update collect_settings set value = to_char(now(), 'YYYY-MM-DD HH24:MI'), updated_at = now()
   where key = 'last_pull_at';
  update collect_settings set value = coalesce(p_batch->>'created_at',''), updated_at = now()
   where key = 'last_success_batch_at';

  return jsonb_build_object('batch_row_id', v_batch_id, 'inserted', v_inserted,
                            'filled', v_filled, 'conflicts', v_conflicts, 'skipped', v_skipped);
end;
$$;

revoke all on function public.apply_factory_batch(jsonb) from public, anon, authenticated;
grant execute on function public.apply_factory_batch(jsonb) to service_role;

-- ---------- 4. 执行后自检 ----------
-- 类型分布（食品应为绝大多数，包材在采集跑起来后逐步增加）
-- select factory_kind, count(*) from public.factory_resources group by 1;
--
-- 视图是否已带新列
-- select factory_kind from public.factory_public limit 1;

-- ---------- 回滚（只在确实要撤销时执行） ----------
-- 视图与函数需先回到 20261203_factory_read_channel.sql / 20261202_factory_dedupe_fix.sql 的版本，
-- 再执行下面两行；直接 drop 列会让旧函数在 insert 时报错。
--
-- alter table public.factory_resources drop constraint if exists factory_resources_kind_check;
-- alter table public.factory_resources drop column if exists factory_kind;
