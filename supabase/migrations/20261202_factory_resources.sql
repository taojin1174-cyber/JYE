-- 20261202_factory_resources.sql
-- 工厂资源库（资源中心 · 工厂资源）· Supabase / PostgreSQL 版
--
-- 字段来源：D:\YPSP【2026】\【云端网站】\自动化版块\资源中心：自动收集工厂资源
--   · 主表字段与 website/migration-001.sql 完全同名、同含义，未改名、未删列、未加业务字段。
--   · 唯一差异是宿主从 SQLite 换成 PostgreSQL，因此类型与自增写法不同（TEXT→text，INTEGER AUTOINCREMENT→bigserial）。
--   · 这样导出的 JSON 可以直接灌进另一个网站的 SQLite 库，不需要再做字段映射。
--
-- 只加列、只建表，不删数据、不改已有列。重复执行安全（IF NOT EXISTS）。

-- ---------- 主表 ----------
create table if not exists public.factory_resources (
  id               bigserial primary key,
  name             text not null default '',
  province         text not null default '',
  city             text not null default '',
  address          text not null default '',
  credit_code      text not null default '',
  name_norm        text not null default '',
  contact_name     text not null default '',
  contact_phone    text not null default '',
  products         text not null default '',
  certifications   text not null default '',
  capacity         text not null default '',
  license          text not null default '',
  scale            text not null default '',
  area             text not null default '',
  personnel        text not null default '',
  moq              text not null default '',
  lead_time        text not null default '',
  price_range      text not null default '',
  communication    text not null default '',
  notes            text not null default '',
  rating           integer not null default 0,
  source_key       text not null default '',
  source_sheet     text not null default '',
  data_origin      text not null default 'import',     -- manual / import / web
  verify_status    text not null default 'verified',   -- unverified / verified
  source_url       text not null default '',
  collected_at     text not null default '',
  last_checked_at  text not null default '',
  oem_status       text not null default 'pending',
  search_text      text not null default '',
  created_at       timestamptz not null default now()
);

create index if not exists idx_factory_credit_code on public.factory_resources (credit_code) where credit_code <> '';
create index if not exists idx_factory_name_norm   on public.factory_resources (name_norm, province);
create index if not exists idx_factory_province    on public.factory_resources (province);
create index if not exists idx_factory_origin      on public.factory_resources (data_origin);

-- ---------- 采集设置 ----------
create table if not exists public.collect_settings (
  key        text primary key,
  value      text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.collect_settings (key, value) values
  ('auto_pull_enabled',       '0'),
  ('new_factory_auto_import', '1'),   -- 本项目的取舍：用户要求「自动录入」，因此默认开启；记录仍标 unverified，可回滚
  ('pull_source',             'github'),
  ('last_pull_at',            ''),
  ('last_success_batch_at',   '')
on conflict (key) do nothing;

-- ---------- 批次 ----------
create table if not exists public.collect_batches (
  id            bigserial primary key,
  batch_id      text not null unique,
  created_at    text not null default '',
  pulled_at     timestamptz not null default now(),
  pulled_by     text not null default '',
  file_sha256   text not null default '',
  rule_version  text not null default '',
  keywords_json text not null default '[]',
  stats_json    text not null default '{}',
  leads_json    text not null default '[]',
  status        text not null default 'pending_review'
                check (status in ('pending_review','partially_applied','applied','reverted','rejected')),
  note          text not null default ''
);

-- ---------- 候选 ----------
create table if not exists public.collect_candidates (
  id                bigserial primary key,
  batch_id          bigint not null references public.collect_batches(id) on delete cascade,
  dedupe_key        text not null default '',
  payload_json      text not null default '{}',
  name              text not null default '',
  name_norm         text not null default '',
  province          text not null default '',
  city              text not null default '',
  address           text not null default '',
  credit_code       text not null default '',
  source_url        text not null default '',
  decision          text not null check (decision in ('new','fill','conflict','suspected_duplicate')),
  match_factory_id  bigint,
  match_reason      text not null default '',
  status            text not null default 'pending'
                    check (status in ('pending','approved','rejected','applied','reverted')),
  reviewed_by       text not null default '',
  reviewed_at       text not null default '',
  unique (batch_id, dedupe_key)
);
create index if not exists idx_cand_batch on public.collect_candidates (batch_id, status);

-- ---------- 待确认记录 ----------
create table if not exists public.collect_pending_changes (
  id             bigserial primary key,
  factory_id     bigint not null,
  field          text not null,
  current_value  text not null default '',
  proposed_value text not null,
  source_url     text not null default '',
  evidence       text not null default '',
  collected_at   text not null default '',
  batch_id       bigint references public.collect_batches(id) on delete set null,
  candidate_id   bigint,
  status         text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn')),
  decided_by     text not null default '',
  decided_at     text not null default '',
  created_at     timestamptz not null default now()
);
create index if not exists idx_pending_factory on public.collect_pending_changes (factory_id, status);

-- ---------- 变更日志 ----------
create table if not exists public.collect_change_log (
  id           bigserial primary key,
  batch_id     bigint,
  candidate_id bigint,
  factory_id   bigint not null,
  field        text not null,
  old_value    text not null default '',
  new_value    text not null default '',
  action       text not null check (action in ('create','fill','accept_change')),
  source_url   text not null default '',
  actor        text not null default '',
  created_at   timestamptz not null default now(),
  reverted_at  timestamptz
);
create index if not exists idx_changelog_batch   on public.collect_change_log (batch_id, reverted_at);
create index if not exists idx_changelog_factory on public.collect_change_log (factory_id);

-- ---------- 排除名单 ----------
create table if not exists public.factory_exclusions (
  id           bigserial primary key,
  credit_code  text not null default '',
  name_norm    text not null default '',
  province     text not null default '',
  city         text not null default '',
  display_name text not null default '',
  origin       text not null check (origin in ('deleted','rejected','manual')),
  reason       text not null default '',
  created_by   text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists idx_excl_credit on public.factory_exclusions (credit_code) where credit_code <> '';
create index if not exists idx_excl_name   on public.factory_exclusions (name_norm, province);

-- ---------- 权限 ----------
-- 页面只读：登录成员可看工厂库与采集结果；写入只允许 service_role（GitHub Actions）。
-- 注意：不要在 anon 上开写策略——前端包里的公钥是公开的。
alter table public.factory_resources     enable row level security;
alter table public.collect_batches       enable row level security;
alter table public.collect_candidates    enable row level security;
alter table public.collect_pending_changes enable row level security;
alter table public.collect_change_log    enable row level security;
alter table public.factory_exclusions    enable row level security;
alter table public.collect_settings      enable row level security;

drop policy if exists factory_read on public.factory_resources;
create policy factory_read on public.factory_resources for select to authenticated using (true);

drop policy if exists collect_batches_read on public.collect_batches;
create policy collect_batches_read on public.collect_batches for select to authenticated using (true);

drop policy if exists collect_candidates_read on public.collect_candidates;
create policy collect_candidates_read on public.collect_candidates for select to authenticated using (true);

drop policy if exists collect_pending_read on public.collect_pending_changes;
create policy collect_pending_read on public.collect_pending_changes for select to authenticated using (true);

drop policy if exists collect_log_read on public.collect_change_log;
create policy collect_log_read on public.collect_change_log for select to authenticated using (true);

drop policy if exists factory_exclusions_read on public.factory_exclusions;
create policy factory_exclusions_read on public.factory_exclusions for select to authenticated using (true);

drop policy if exists collect_settings_read on public.collect_settings;
create policy collect_settings_read on public.collect_settings for select to authenticated using (true);

-- ---------- 入库函数：一批一个事务 ----------
-- 由 GitHub Actions 用 service_role 调用。整批失败整体回滚，不会留半截数据。
-- 入参 p_batch：
--   { batch_id, created_at, rule_version, file_sha256, keywords:[], stats:{}, leads:[],
--     candidates:[{ dedupe_key, decision, name, name_norm, province, city, address, credit_code,
--                   source_url, collected_at, match_factory_id, match_reason, payload:{...} }] }
-- 返回：{ batch_row_id, inserted, filled, conflicts, skipped }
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
