// 零依赖 xlsx 读取：只做官方名单需要的那一点事（取单元格文本、保留空列）。
//
// 为什么不引 sheetjs：官方名单是每周固定跑的一次性小文件（几十 KB），
// 引一个 1 MB 的库只为了读三列不值当；而且 Actions 里多一个依赖就多一个供应链风险。
// 这里用 node 自带的 zlib 解 zip，再用标签扫描读 sheet XML —— 够用，且逻辑可测。
//
// 已知边界：不处理 .xls（BIFF 二进制，另一套格式）、不处理加密文件。
// 遇到这两种，调用方应回退到 HTML 表格或跳过，不要静默产出空名单。

import zlib from 'node:zlib';

const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;

/** 从 zip 里取出所有条目。中央目录优先（比逐个扫本地头可靠）。 */
export function unzip(buf) {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error('不是合法的 xlsx（找不到 zip 中央目录）');
  const count = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let i = 0; i < count; i += 1) {
    if (ptr + 46 > buf.length || buf.readUInt32LE(ptr) !== SIG_CEN) break;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOff = buf.readUInt32LE(ptr + 42);
    const name = buf.toString('utf8', ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;
    if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== SIG_LOC) continue;
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + compSize);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, zlib.inflateRawSync(raw));
    // 其它压缩方式（极少见）直接跳过，调用方会当成缺 sheet 处理
  }
  return out;
}

function findEocd(buf) {
  // EOCD 后面最多跟 65535 字节注释，从尾部往前找签名
  const from = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= from; i -= 1) {
    if (buf.readUInt32LE(i) === SIG_EOCD) return i;
  }
  return -1;
}

const decodeXml = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (m, e) => {
  switch (e) {
    case 'lt': return '<';
    case 'gt': return '>';
    case 'amp': return '&';
    case 'quot': return '"';
    case 'apos': return "'";
    default: return e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : m;
  }
});

const colIndex = (ref) => {
  const m = /^([A-Z]+)/.exec(ref || '');
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** 共享字符串表：一个 <si> 里可能有多段 <t>（富文本），拼起来。 */
function readSharedStrings(xml) {
  const list = [];
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = re.exec(xml))) {
    const parts = m[1].match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
    list.push(decodeXml(parts.map((p) => p.replace(/<[^>]+>/g, '')).join('')));
  }
  return list;
}

const isDateFormat = (styleXml, styleIdx) => {
  const fmts = [...styleXml.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)]
    .reduce((m, [, id, code]) => m.set(Number(id), code), new Map());
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styleXml);
  if (!xfs) return false;
  const items = xfs[1].match(/<xf\b[^>]*\/?>/g) || [];
  const xf = items[styleIdx];
  if (!xf) return false;
  const id = Number((/numFmtId="(\d+)"/.exec(xf) || [])[1] || 0);
  if (id >= 14 && id <= 22) return true;                  // 内置日期格式
  if (id >= 27 && id <= 36) return true;                  // 内置中日韩日期格式
  const code = fmts.get(id);
  return Boolean(code && /[ymd年月日]/.test(code) && !/^[#0.,%]+$/.test(code));
};

const serialToDate = (n) => {
  // Excel 1900 日期系统：序列号 1 = 1900-01-01（含著名的 1900 闰年 bug，用 1899-12-30 起算可对齐）
  const ms = Math.round((n - 25569) * 86400000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

/**
 * 读出第一个（或指定）工作表的二维文本数组。
 * 空单元格保留为空串占位，保证列号不串位。
 */
export function readSheet(buf, { sheetIndex = 0 } = {}) {
  const files = unzip(buf);
  const shared = files.has('xl/sharedStrings.xml')
    ? readSharedStrings(files.get('xl/sharedStrings.xml').toString('utf8'))
    : [];
  const styles = files.has('xl/styles.xml') ? files.get('xl/styles.xml').toString('utf8') : '';

  let sheetName = `xl/worksheets/sheet${sheetIndex + 1}.xml`;
  if (!files.has(sheetName)) {
    const first = [...files.keys()].find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    if (!first) throw new Error('xlsx 里没有工作表');
    sheetName = first;
  }
  const xml = files.get(sheetName).toString('utf8');

  const rows = [];
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(xml))) {
    const r = Number((/r="(\d+)"/.exec(rm[1]) || [])[1] || rows.length + 1);
    const cells = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRe.exec(rm[2]))) {
      const attrs = cm[1] || '';
      const body = cm[2] || '';
      const ref = (/r="([A-Z]+\d+)"/.exec(attrs) || [])[1] || '';
      const type = (/t="([^"]+)"/.exec(attrs) || [])[1] || '';
      const styleIdx = Number((/s="(\d+)"/.exec(attrs) || [])[1] || 0);
      const idx = colIndex(ref);
      if (idx < 0) continue;

      let value = '';
      if (type === 'inlineStr') {
        value = decodeXml((body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [])
          .map((p) => p.replace(/<[^>]+>/g, '')).join(''));
      } else {
        const v = (/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body) || [])[1];
        if (v == null) value = '';
        else if (type === 's') value = shared[Number(v)] ?? '';
        else if (type === 'str') value = decodeXml(v);
        else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
        else if (/^-?\d+(\.\d+)?$/.test(v)) {
          value = styleIdx && isDateFormat(styles, styleIdx) ? serialToDate(Number(v)) : v;
        } else value = decodeXml(v);
      }
      while (cells.length < idx) cells.push('');
      cells[idx] = String(value).replace(/\s+/g, ' ').trim();
    }
    while (rows.length < r - 1) rows.push([]);
    rows[r - 1] = cells;
  }
  return rows;
}

/**
 * 读出所有工作表，返回 [{ name, rows }]。
 * 官方名单常把「食品」和「食品添加剂」分成两个 sheet，只读第一个会漏掉一半。
 */
export function readAllSheets(buf) {
  const files = unzip(buf);
  const names = [...files.keys()]
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')));
  return names.map((n, i) => ({ name: n, rows: readSheet(buf, { sheetIndex: i }) }));
}

/** 把二维表转成对象数组：按表头行取列名，自动跳过表头上方的标题行。 */export function tableToObjects(rows, { headerHints = [], maxScan = 8 } = {}) {
  const norm = (s) => String(s ?? '').replace(/[\s\u3000]/g, '').replace(/[（(].*?[)）]/g, '');
  // 政府表格常有「合并表头 + 真实表头」两行（河南就是：第 2 行写单位地址/许可内容，
  // 第 3 行才是住所/生产地址/品种明细）。合并表头会把「单位地址」拆成两列，
  // 命中数可能与真实表头打平，所以平手时取靠后的那行；否则会拿合并表头当列名，
  // 品种明细、产品类别这些列就全丢了。
  let headerAt = -1;
  let bestHit = 1;
  for (let i = 0; i < Math.min(rows.length, maxScan); i += 1) {
    const row = rows[i] || [];
    const hit = row.filter((c) => headerHints.some((h) => norm(c).includes(h))).length;
    if (hit >= bestHit && hit >= 2) { bestHit = hit; headerAt = i; }
  }
  if (headerAt < 0) return { header: [], objects: [] };
  const header = (rows[headerAt] || []).map((c) => norm(c));
  const objects = [];
  for (let i = headerAt + 1; i < rows.length; i += 1) {
    const row = rows[i] || [];
    if (!row.some((c) => c)) continue;
    const obj = {};
    header.forEach((h, j) => { if (h) obj[h] = row[j] ?? ''; });
    objects.push(obj);
  }
  return { header, objects };
}
