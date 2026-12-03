// 给「本地采集器」产出的未签名批次补签，落进 ingest 的收件箱。
//
// 为什么要这一步：本地电脑上没有签名私钥（它只存在于仓库 Secrets），
// 所以本地只能产出明文批次；签名必须在 CI 里做，做完立刻走同一条
// 「验签 → 判重 → 入库」通道，不新增第二条写库路径。
//
// 输入：IN_DIR（默认 local-batches）下所有 .json，形如 { schema:'factory-batch/1', ... }
// 输出：OUT_DIR（默认 .factory-inbox/batches）下 <batch_id>.json，形如 { alg, key_id, payload, sig }
import fs from 'node:fs';
import path from 'node:path';
import { signString } from '../automation/factory-collector/lib.mjs';

const IN_DIR = process.env.IN_DIR || 'local-batches';
const OUT_DIR = process.env.OUT_DIR || '.factory-inbox/batches';
const KEY = process.env.SIGNING_PRIVATE_KEY || '';
const KEY_ID = process.env.SIGNING_KEY_ID || 'k1';

if (!KEY) {
  console.error('缺少 SIGNING_PRIVATE_KEY');
  process.exit(1);
}
if (!fs.existsSync(IN_DIR)) {
  console.error(`输入目录不存在：${IN_DIR}`);
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const files = fs.readdirSync(IN_DIR).filter((f) => f.endsWith('.json')).sort();
if (!files.length) {
  console.error(`输入目录里没有 .json：${IN_DIR}`);
  process.exit(1);
}

let ok = 0;
for (const name of files) {
  const raw = fs.readFileSync(path.join(IN_DIR, name), 'utf8');
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (e) {
    console.error(`跳过 ${name}：不是合法 JSON（${e.message}）`);
    continue;
  }
  // 已经签过的（顶层是 {alg,payload,sig}）原样复制，避免二次包裹导致验签失败。
  const body = payload && payload.alg === 'ed25519'
    ? raw
    : JSON.stringify({ alg: 'ed25519', key_id: KEY_ID, payload: raw.trim(), sig: signString(raw.trim(), KEY) });
  const batchId = payload.batch_id || path.basename(name, '.json');
  const file = path.join(OUT_DIR, `${batchId}.json`);
  fs.writeFileSync(`${file}.tmp`, body);
  fs.renameSync(`${file}.tmp`, file);
  const n = Array.isArray(payload.factories) ? payload.factories.length : 0;
  console.log(`已签名 ${batchId}（${n} 条）→ ${file}`);
  ok += 1;
}
console.log(`共签名 ${ok} 个批次`);
if (!ok) process.exit(1);
