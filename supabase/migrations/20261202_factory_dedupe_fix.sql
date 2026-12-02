-- 20261202_factory_dedupe_fix.sql
-- 入库判重补丁：堵住「同一个厂被录两次」的最后一个缺口。
--
-- 现象：源页没写省份时（如只有「涪陵区」不写「重庆」），apply_factory_batch 的
--       事务内二次判重条件是 name_norm + province，候选省份为空就匹配不上，
--       于是同名企业被再插一行。库中涪陵榨菜 #2/#3 就是这么来的。
--
-- 做法：只替换 apply_factory_batch 函数体，其他什么都没动（表结构、字段、策略均不变）。
--       两条新增判重都带 having count(*) = 1，全国同名多厂时不会盲并。
--
-- 执行位置：Supabase Dashboard → SQL Editor。整段粘贴执行，重复执行安全。
-- 影响：仅影响此后新入库的批次；已有重复行不会自动消失（清理见文件末尾，默认注释）。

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
    -- 不加这两条，源页没写省份时同一家会被再插一行（涪陵榨菜 #2/#3 即此情形）。
    -- 必须限定 count(*) = 1：全国同名多厂（如各地都有「XX食品厂」）时不能盲并。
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
                                     source_url, collected_at, last_checked_at, search_text)
      values (coalesce(v_fields->>'name',''), v_province, v_city, coalesce(v_fields->>'address',''),
              v_credit, v_name_norm, coalesce(v_fields->>'contact_name',''),
              coalesce(v_fields->>'contact_phone',''), coalesce(v_fields->>'products',''),
              coalesce(v_fields->>'certifications',''), coalesce(v_fields->>'capacity',''),
              'web:' || coalesce(nullif(v_credit,''), md5(v_name_norm || v_province || coalesce(v_fields->>'address',''))),
              '网络采集', 'web', 'unverified', coalesce(v_cand->>'source_url',''),
              coalesce(v_fields->>'collected_at',''), coalesce(v_fields->>'collected_at',''),
              concat_ws(' ', coalesce(v_fields->>'name',''), v_province, v_city, coalesce(v_fields->>'products','')))
      returning id into v_fid;

      insert into collect_change_log (batch_id, factory_id, field, old_value, new_value, action, source_url, actor)
      values (v_batch_id, v_fid, '*', '', coalesce(v_fields->>'name',''), 'create',
              coalesce(v_cand->>'source_url',''), 'github-actions');
      v_inserted := v_inserted + 1;

    elsif v_fid is not null then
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

-- ---------- 以下为可选的存量清理，默认不执行 ----------
-- 先看清楚再决定：把缺字段那条独有的内容并到信息更全的那条，再删掉它。
--
-- update public.factory_resources t
--    set contact_name   = coalesce(nullif(t.contact_name, ''),   s.contact_name),
--        certifications = coalesce(nullif(t.certifications, ''), s.certifications),
--        products       = coalesce(nullif(t.products, ''),       s.products)
--   from public.factory_resources s
--  where t.id = 3
--    and s.id = 2
--    and s.name_norm = t.name_norm;
--
-- delete from public.factory_resources
--  where id = 2
--    and name_norm like '%涪陵榨菜%'
--    and coalesce(credit_code, '') = '';
--
-- 验证：应返回 0
-- select count(*) from public.factory_resources where name_norm like '%涪陵榨菜%';
