// 工厂批次入库：验签 → 校验 → 匹配 → 写库（Supabase，service_role）。
//
// 为什么不在网页里做：肉价通是纯静态站，前端包里的公钥是公开的，
// 任何「浏览器直连 GitHub 拉批次并写入」的做法都等于把写权限交给每个访客。
// 因此这一步跑在 GitHub Actions（同样在云端），密钥只存在于仓库 Secrets。
//
// 与参考任务书的差异（按用户 2026-12-02 的要求调整，其他地方不放宽）：
//   · 任务书要求试运行期间全部进审核区、不自动入库；
//   · 用户要求「自动录入数据库、让系统自己运转」，因此 collect_settings.new_factory_auto_import 默认 1：
//     新工厂直接入库，但标 data_origin=web、verify_status=unverified，并写 collect_change_log 可回滚；
//     与已有工厂内容不一致的字段一律进 collect_pending_changes，绝不覆盖人工内容。
import fs from 'node:fs';
import path from 'node:path';
import {
  verifyBatchFile, decideMatch, planFieldUpdates, normalizeName, mergeBatchCandidates,
} from '../automation/factory-collector/inbox-verify.mjs';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const PUBKEY = process.env.FACTORY_INBOX_PUBKEY || '';
const INBOX = process.env.INBOX_DIR || '.factory-inbox';
const LIMIT = Number(process.env.INGEST_LIMIT || 5);

const log = (...a) => console.log(...a);
// 失败信息同时走 ::error:: 注解：workflow 日志要 admin 权限才能下载，
// 但注解在公开仓库里可读（/check-runs/{id}/annotations），排查时不用等用户截图。
const fail = (msg) => { console.error(msg); console.error(`::error::${String(msg).replace(/\n/g, ' ')}`); process.exitCode = 1; };

if (!SUPABASE_URL || !SERVICE_KEY) fail('缺少 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY');
if (!PUBKEY) fail('缺少 FACTORY_INBOX_PUBKEY（验签公钥）');
if (process.exitCode) process.exit(1);

const HEADERS = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
};

async function request(pathname, { method = 'GET', body } = {}) {
  const res = await fetch(`${SUPABASE_URL}${pathname}`, {
    method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let value = null;
  try { value = text ? JSON.parse(text) : null; } catch { /* 非 JSON */ }
  if (!res.ok) throw new Error(`${method} ${pathname} → ${res.status} ${value?.message || text.slice(0, 160)}`);
  return value;
}

/** 读全表（PostgREST 默认 1000 行一页，这里翻页取完）。 */
async function readAll(table, select, order = 'id') {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await request(`/rest/v1/${table}?select=${select}&order=${order}.asc&limit=1000&offset=${from}`);
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

function listBatches() {
  const dir = path.join(INBOX, 'batches');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.endsWith('.tmp'))
    .map((f) => ({ file: path.join(dir, f), name: f }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function markDone(file) {
  const dir = path.join(INBOX, 'processed');
  fs.mkdirSync(dir, { recursive: true });
  try { fs.renameSync(file, path.join(dir, path.basename(file))); }
  catch { try { fs.unlinkSync(file); } catch { /* 忽略 */ } }
}

/** 名称规范化后的同族索引：只把「可能相关」的行交给匹配函数，避免全表两两比较。 */
function indexBy(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!k) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return map;
}

async function main() {
  const files = listBatches().slice(0, LIMIT);
  if (!files.length) { log('收件目录没有待入库批次'); return; }

  const factories = await readAll('factory_resources',
    'id,name,name_norm,province,city,address,credit_code,contact_name,contact_phone,products,certifications,capacity,source_url');
  const exclusions = await readAll('factory_exclusions', 'id,credit_code,name_norm,province,city');
  const byCredit = indexBy(factories, (f) => f.credit_code);
  const byName = indexBy(factories, (f) => f.name_norm);
  const exByCredit = indexBy(exclusions, (x) => x.credit_code);
  const exByName = indexBy(exclusions, (x) => x.name_norm);

  let totalNew = 0, totalFill = 0, totalConflict = 0, totalSkipped = 0, done = 0;

  for (const item of files) {
    const text = fs.readFileSync(item.file, 'utf8');
    let verified;
    try {
      verified = verifyBatchFile(text, { publicKeyPem: PUBKEY });
    } catch (error) {
      // 验签失败的批次不删除：留在原地等人工确认，绝不入库。
      fail(`批次 ${item.name} 被拒绝：${error.code || ''} ${error.message}`);
      continue;
    }
    const { batch, fileSha256 } = verified;
    const candidates = [];

    for (const f of batch.factories) {
      const key = f.credit_code ? `cc:${f.credit_code}` : `nm:${normalizeName(f.name)}|${f.province}|${f.city}`;
      const relatedFactories = f.credit_code ? (byCredit.get(f.credit_code) || []) : (byName.get(normalizeName(f.name)) || []);
      const relatedExclusions = f.credit_code ? (exByCredit.get(f.credit_code) || []) : (exByName.get(normalizeName(f.name)) || []);
      const match = decideMatch(f, { factories: relatedFactories, exclusions: relatedExclusions });

      if (match.decision === 'excluded') { totalSkipped += 1; continue; }

      const existing = match.factory_id ? factories.find((x) => x.id === match.factory_id) : null;
      let decision = 'new';
      if (match.decision === 'suspected_duplicate') decision = 'suspected_duplicate';
      else if (existing) {
        const plan = planFieldUpdates(existing, f);
        decision = plan.conflicts.length ? 'conflict' : 'fill';
      }

      candidates.push({
        dedupe_key: key,
        decision,
        name: f.name,
        name_norm: normalizeName(f.name),
        province: f.province || '',
        city: f.city || '',
        address: f.address || '',
        credit_code: f.credit_code || '',
        source_url: f.source_url,
        collected_at: f.collected_at || '',
        match_factory_id: match.factory_id ?? null,
        match_reason: match.reason || '',
        // 入库函数从候选顶层取该值决定 food / packaging（见 20261203_factory_kind.sql）。
        factory_kind: f.factory_kind || 'food',
        payload: f,
      });
    }

    // 同一批里不同来源页可能抽到同一家公司，先归并再提交，避免一次采集插出重复行。
    const { list: mergedCandidates, merged: mergedInBatch } = mergeBatchCandidates(candidates);

    // collect_candidates 上有 (batch_id, dedupe_key) 唯一约束：同一批里出现同 key 两条，
    // 整批直接 409 全丢（全国批次的 xkall10 / xkall13 就是这么废掉的）。
    // 同 key 的成因是同名同省同市、又都没有信用代码的两个厂区——它们确实是两家，
    // 但一张证一条记录的口径下只能留一条：保留字段更全的，证号合并留痕。
    const byKey = new Map();
    let mergedByKey = 0;
    const score = (x) => ['address', 'products', 'contact_phone', 'contact_name', 'credit_code']
      .reduce((s, k) => s + (String(x.payload?.[k] || '').trim() ? 1 : 0), 0);
    for (const c of mergedCandidates) {
      const hit = byKey.get(c.dedupe_key);
      if (!hit) { byKey.set(c.dedupe_key, c); continue; }
      const [keep, extra] = score(c) > score(hit) ? [c, hit] : [hit, c];
      const certs = [keep.payload?.certifications, extra.payload?.certifications]
        .map((v) => String(v || '').trim()).filter(Boolean);
      if (certs.length > 1) {
        const joined = [...new Set(certs.flatMap((v) => v.split('、')))].join('、').slice(0, 200);
        keep.payload = { ...keep.payload, certifications: joined };
        keep.certifications = joined;
      }
      byKey.set(c.dedupe_key, keep);
      mergedByKey += 1;
    }
    const dedupedCandidates = [...byKey.values()];
    if (mergedByKey) log(`批次 ${batch.batch_id}：同 key 收敛 ${mergedByKey} 条`);

    // 单批失败不再中断整个任务：29 个批次里坏一个，其余 28 个仍要入库，
    // 失败原因经 ::error:: 注解暴露出来，事后再单独补这一批。
    let result = null;
    try {
      result = await request('/rest/v1/rpc/apply_factory_batch', {
        method: 'POST',
        body: {
          p_batch: {
            batch_id: batch.batch_id,
            created_at: batch.created_at,
            rule_version: batch.rule_version,
            file_sha256: fileSha256,
            keywords: JSON.stringify(batch.keywords),
            stats: JSON.stringify({
              ...batch.stats,
              candidate_count: dedupedCandidates.length,
              excluded_count: batch.factories.length - candidates.length - (batch._declined || 0),
              warnings: batch.warnings || [],
            }),
            leads: JSON.stringify(batch.leads),
            candidates: dedupedCandidates,
          },
        },
      });
    } catch (error) {
      const detail = String(error?.message || error).replace(/\s+/g, ' ').slice(0, 240);
      fail(`批次 ${batch.batch_id}（${batch.factories.length} 条）入库失败：${detail}`);
      continue;
    }

    if (result?.duplicate) {
      log(`批次 ${batch.batch_id} 已入库过，跳过`);
      markDone(item.file);
      continue;
    }

    totalNew += result?.inserted || 0;
    totalFill += result?.filled || 0;
    totalConflict += result?.conflicts || 0;
    totalSkipped += result?.skipped || 0;
    done += 1;
    log(`批次 ${batch.batch_id}：新增 ${result?.inserted || 0} 家｜补空 ${result?.filled || 0} 项｜待确认 ${result?.conflicts || 0} 项｜跳过 ${result?.skipped || 0} 条`
      + (mergedInBatch ? `｜批内合并 ${mergedInBatch} 条` : ''));
    markDone(item.file);
  }

  log(`完成 ${done} 批：新增 ${totalNew} 家，补空 ${totalFill} 项，待确认 ${totalConflict} 项，排除 ${totalSkipped} 条`);
  // 同上：注解在公开仓库可读，方便不登录也能确认「入库了多少家」。
  log(`::notice::工厂入库完成 ${done} 批：新增 ${totalNew} 家，补空 ${totalFill} 项，待确认 ${totalConflict} 项`);
}

main().catch((error) => {
  fail(`入库失败：${String(error?.message || error).slice(0, 300)}`);
  process.exit(1);
});
