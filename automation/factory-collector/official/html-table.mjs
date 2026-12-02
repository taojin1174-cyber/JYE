// 零依赖 HTML 表格解析：各省/市/县局的名单公告有一半是直接贴在页面里的表格，
// 没有附件可下。政府站点的表格结构很简单（tr/td + 少量 colspan），
// 用正则扫描足够，不必引 cheerio。
//
// 已知边界：rowspan 不做纵向合并（会在下一行留下错位），因此调用方必须
// 靠「表头同义词 + 值形态校验（比如信用代码 18 位、证号 SC+14 位）」兜底，
// 不能假设列号固定。

const decode = (s) => String(s ?? '')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<\/(p|div|li)>/gi, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/&(lt|gt|amp|quot|apos|nbsp|#\d+|#x[0-9a-fA-F]+);/g, (m, e) => {
    switch (e) {
      case 'lt': return '<';
      case 'gt': return '>';
      case 'amp': return '&';
      case 'quot': return '"';
      case 'apos': return "'";
      case 'nbsp': return ' ';
      default: return e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : m;
    }
  })
  .replace(/[\s\u3000]+/g, ' ')
  .trim();

/** 解析页面里所有表格，返回 [{ rows: string[][], headerRow: number }]。 */
export function parseTables(html) {
  const tables = [];
  const tRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tm;
  while ((tm = tRe.exec(html))) {
    const rows = [];
    const rRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm;
    while ((rm = rRe.exec(tm[1]))) {
      const cells = [];
      const cRe = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
      let cm;
      while ((cm = cRe.exec(rm[1]))) {
        const span = Number((/colspan\s*=\s*["']?(\d+)/i.exec(cm[2]) || [])[1] || 1);
        const text = decode(cm[3]);
        cells.push(text);
        // colspan 补空位，保证后续列不左移
        for (let k = 1; k < Math.min(span, 20); k += 1) cells.push('');
      }
      if (cells.length) rows.push(cells);
    }
    if (rows.length) tables.push({ rows });
  }
  return tables;
}

/**
 * 从页面里挑出「最像名单」的那张表：行数最多、且表头含两个以上关键词。
 * 政府页面常把导航、页脚也做成表格，直接取第一张会抓错。
 */
export function pickListTable(html, headerHints) {
  const norm = (s) => String(s ?? '').replace(/[\s\u3000]/g, '').replace(/[（(].*?[)）]/g, '');
  let best = null;
  for (const t of parseTables(html)) {
    // 同一张表里也可能有「合并表头 + 真实表头」两行，平手时取靠后的一行
    let at = -1;
    let bestHit = 1;
    for (let i = 0; i < Math.min(t.rows.length, 6); i += 1) {
      const row = t.rows[i] || [];
      const hit = row.filter((c) => headerHints.some((h) => norm(c).includes(h))).length;
      if (hit >= bestHit && hit >= 2) { bestHit = hit; at = i; }
    }
    if (at >= 0 && (!best || t.rows.length > best.rows.length)) best = { ...t, headerRow: at };
  }
  return best;
}

/** 表 → 对象数组（按表头列名取值，跳过表头上方的标题行）。 */
export function rowsToObjects(table) {
  if (!table) return { header: [], objects: [] };
  const norm = (s) => String(s ?? '').replace(/[\s\u3000]/g, '').replace(/[（(].*?[)）]/g, '');
  const header = (table.rows[table.headerRow] || []).map(norm);
  const objects = [];
  for (let i = table.headerRow + 1; i < table.rows.length; i += 1) {
    const row = table.rows[i] || [];
    if (!row.some((c) => c && c !== '#')) continue;
    const obj = {};
    header.forEach((h, j) => { if (h && obj[h] === undefined) obj[h] = row[j] ?? ''; });
    objects.push(obj);
  }
  return { header, objects };
}
