import { readFile,mkdir,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setDefaultResultOrder } from 'node:dns';
import { dayString, provinces } from '../src/core.js';

// GitHub Actions 等云端环境可能优先解析 IPv6，而国内行情站的 IPv6 常常不通，
// 表现为整站 ETIMEDOUT。强制 IPv4 优先，本机与云端行为一致。
setDefaultResultOrder('ipv4first');

const ENTITIES={'&nbsp;':' ','&#160;':' ','&amp;':'&','&quot;':'"','&#39;':"'",'&lt;':'<','&gt;':'>','&ge;':'≥','&le;':'≤','&plusmn;':'±','&mdash;':'—','&hellip;':'…','&ldquo;':'“','&rdquo;':'”','&middot;':'·'};
const clean=value=>String(value).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]*>/g,' ').replace(/&(?:#160|nbsp|amp|quot|#39|lt|gt|ge|le|plusmn|mdash|hellip|ldquo|rdquo|middot);/gi,m=>ENTITIES[m.toLowerCase()]??' ').replace(/\s+/g,' ').trim();
const attr=(html,key)=>html.match(new RegExp(`\\b${key}\\s*=\\s*["']([^"']*)["']`,'i'))?.[1];
const dateIn=value=>String(value).match(/20\d{2}[-/]\d{2}[-/]\d{2}/)?.[0]?.replaceAll('/','-')||null;
const inferCategory=title=>['猪','鸡','鸭','鹅','羊','牛'].find(c=>title.includes(c))||'';
// 惠农网按栏目页分抓（/p/zhurou/、/p/erou…）。标题不含动物字眼的部位货
// （排骨、猪手、鸡翅…）靠栏目页归属品类，否则被 inferCategory 拦掉，整栏丢失（2026-11-30）。
const URL_CATEGORY={zhurou:'猪',erou:'鹅',jirou:'鸡',yarou:'鸭',niurou:'牛',yangrou:'羊'};
const urlCategory=url=>URL_CATEGORY[String(url).match(/\/p\/([a-z]+)\//)?.[1]||'']||'';

// ---- 报价单位与折算：苗价按只/羽计价，不与毛禽混算 ----
const UNITS=new Set(['元/公斤','元/斤','元/只','元/羽','元/吨']);
const normUnit=value=>String(value||'').replace(/\s+/g,'').replace('千克','公斤');
const round=(n,digits=2)=>Math.round(n*10**digits)/10**digits;
const toKg=(value,unit)=>unit==='元/斤'?round(value*2):unit==='元/公斤'?round(value):unit==='元/吨'?round(value/1000,3):null;
const isUnitCell=value=>UNITS.has(normUnit(value));

function parseRange(text){
 const numbers=[...String(text).matchAll(/\d+(?:\.\d+)?/g)].map(m=>Number(m[0])).filter(n=>n>0);
 if(!numbers.length)return null;
 const low=Math.min(...numbers), high=Math.max(...numbers);
 if(numbers.length===1)return {low,high:/以上|≥|起/.test(text)?null:low};
 return {low,high};
}
function stageOf({unit,name='',group=''}){
 if(/苗/.test(name+group))return '苗';
 if(unit==='元/羽'||unit==='元/只')return /鸽/.test(name+group)?'整只':'苗';
 if(unit==='元/斤')return '毛禽';
 if(unit==='元/公斤'||unit==='元/吨')return '白条/分割';
 return '';
}

// 解析禽网行情正文表格：按“段落标题（品种+单位）”逐行取省区报价
function parsePriceTables(html){
 const rows=[];
 for(const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
  const trs=[...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
   .map(tr=>[...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell=>clean(cell[1])))
   .filter(cells=>cells.length&&cells.some(Boolean));
  if(!trs.length)continue;
  const head=trs[0].map(cell=>cell.replace(/\s+/g,''));
  if(head[0]==='地区'&&head[1]==='市场'){rows.push(...parseWholesaleTable(trs));continue;}
  rows.push(...parseSectionTable(trs));
 }
 return rows;
}
// 白条鸡批发市场表：地区 / 市场 / 当日 / 前一日 / 环比，单位固定元/公斤
function parseWholesaleTable(trs){
 const out=[];
 for(const cells of trs.slice(1)){
  if(cells.length<3)continue;
  const price=parseRange(cells[2]); if(!price)continue;
  const region=cells[0].replace(/(省|市|自治区)$/,'');
  const marketName=cells[1];
  if(!marketName)continue;
  const market={breed:'白条鸡',region,market:marketName,spec:'白条鸡批发',unit:'元/公斤',stage:'白条/分割',price_low:price.low,price_high:price.high??price.low,price_mid:round((price.low+(price.high??price.low))/2),unit_norm:'元/公斤',price_norm_mid:round((price.low+(price.high??price.low))/2),previous:parseRange(cells[3])?.low??null};
  out.push({title:`白条鸡 ${region} ${marketName}`,price_text:`${price.low}${price.high&&price.high!==price.low?`-${price.high}`:''} 元/公斤`,region_text:region,category:'鸡',market,details:`原文：白条鸡批发价，单位元/公斤；前一日 ${market.previous??'未列'}。批发市场报价含规格差异，请打开原文核对。`});
 }
 return out;
}
// 通用分段表：分段行形如 [品种, 单位, 涨跌]，数据行形如 [省区, 价格, 涨跌] 或 [省区, 规格, 价格, 涨跌]
const REGION_HINT=/省|市|自治区|北京|天津|河北|山西|内蒙|辽宁|吉林|黑龙江|上海|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|重庆|四川|贵州|云南|西藏|陕西|甘肃|青海|宁夏|新疆|川渝|粤东|粤中|粤西|鲁苏豫|陕甘宁|东北|华北|华南|华东|华中|西南|西北|到户/;
const SPEC_TOKEN=/^(胴体|活禽|水鸭|旱鸭|棚前|冻品|通货|统货|大规格|小规格|公|母)$/;
function parseSectionTable(trs){
 const out=[];
 let group='',breed='',unit='',lastRegion='';
 for(const row of trs){
  if(row.length===1){
   const text=row[0];
   if(!text||/^备注|^说明|^注[:：]|^数据来源|^单位/.test(text))continue;
   // 形如“安徽/山东/河南”的合并单元格是缺价行的占位，不代表新品种段，跳过但保留当前段状态。
   if(/[/／]/.test(text)&&!/[（(]/.test(text))continue;
   group=text.replace(/[（(][^）)]*[）)]/g,'').trim()||text;breed='';unit='';continue;
  }
  if(isUnitCell(row[1])){breed=row[0];unit=normUnit(row[1]);continue;}
  if(!unit)continue;
  const cells=row.slice();
  const last=cells.at(-1);
  if(cells.length>2&&(/^[+\-±]\d/.test(last)||last===''||/^(持平|上涨|下跌)/.test(last)))cells.pop();
  let spec='',priceText='',label='';
  if(cells.length>=3){label=cells[0];spec=cells[1];priceText=cells[2];}
  else if(cells.length===2){label=cells[0];priceText=cells[1];}
  else{
   const parts=cells[0].split(/[：:]/);
   if(parts.length===2){spec=parts[0].trim();priceText=parts[1].trim();}
   else priceText=cells[0];
  }
  const price=parseRange(priceText); if(!price)continue;
  let region=label,suffix='';
  const colon=label.match(/^(.+?)[：:](.+)$/);
  if(colon){region=colon[1].trim();suffix=colon[2].trim();}
  region=region.replace(/\s+/g,'');
  // “胴体”“活禽”“旱鸭”是规格而非产区，沿用上一行的省区，避免把规格当成地区。
  if(region&&lastRegion&&(SPEC_TOKEN.test(region)||(region.length<=3&&!REGION_HINT.test(region)))){
   spec=[region,spec].filter(Boolean).join(' ');region=lastRegion;
  } else if(region&&REGION_HINT.test(region)) lastRegion=region;
  const breedLabel=[group,breed].filter(Boolean).join('·');
  const category=inferCategory(`${group}${breed}`)||inferCategory(region);
  if(!category)continue;
  const stage=stageOf({unit,name:breed,group});
  const mid=price.high==null?price.low:round((price.low+price.high)/2);
  const specText=[spec,suffix].filter(Boolean).join(' ');
  const market={breed:breedLabel,region,spec:specText,unit,stage,price_low:price.low,price_high:price.high,price_mid:mid,unit_norm:'元/公斤',price_norm_mid:toKg(mid,unit),price_norm_low:toKg(price.low,unit),price_norm_high:price.high==null?null:toKg(price.high,unit)};
  out.push({title:`${breedLabel||'行情'} ${region}${specText?` ${specText}`:''}`.trim(),price_text:`${price.low}${price.high!=null&&price.high!==price.low?`-${price.high}`:`${/以上/.test(priceText)?' 以上':''}`} ${unit}`,region_text:region,category,market,details:`原文：${breedLabel}${suffix?`（${suffix}）`:''}，${region}，单位${unit}。${market.stage==='苗'?'苗价按只/羽计价，不折算为元/公斤。':'规格与成交条件以原文为准。'}`});
 }
 return out;
}
// 石兴鹅/鸡/鸽日报：正文为<div id="article">下的逐行文本，按“鹅/鸡/鸽”分组
function parseDailyOffer(html){
 const block=html.match(/<div[^>]*id=["']article["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||html;
 const paragraphs=[...block.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>clean(m[1])).filter(Boolean);
 const out=[];
 let category='';
 for(const text of paragraphs){
  if(/^(鹅|鸡|鸭|鸽|猪)$/.test(text)){category=text;continue;}
  if(/^备注|^说明/.test(text))continue;
  const matched=text.match(/^(.+?)[（(]\s*元\s*\/\s*(斤|只|公斤|千克|羽)\s*[）)]\s*(.+)$/);
  if(!matched)continue;
  const name=matched[1].replace(/\s+/g,'').replace(/价$/,'');
  const unit=normUnit(`元/${matched[2]}`);
  const price=parseRange(matched[3]); if(!price)continue;
  const kind=category||inferCategory(name);
  if(!kind)continue;
  const region=name.match(/^(清远|高要|江门|阳江|白沙|惠州|粤东|粤中|粤西|广西|广东|福建|川渝|江苏|安徽|山东)/)?.[1]||'';
  const stage=stageOf({unit,name});
  const mid=price.high==null?price.low:round((price.low+price.high)/2);
  const market={breed:name,region,spec:'',unit,stage,price_low:price.low,price_high:price.high,price_mid:mid,unit_norm:'元/公斤',price_norm_mid:toKg(mid,unit),price_norm_low:toKg(price.low,unit),price_norm_high:price.high==null?null:toKg(price.high,unit)};
  out.push({title:`${kind}·${name}`,price_text:`${price.low}${price.high!=null&&price.high!==price.low?`-${price.high}`:`${/以上/.test(matched[3])?' 以上':''}`} ${unit}`,region_text:region||'原文范围',category:kind,market,details:`原文：${name}（${unit}）${matched[3]}。${stage==='苗'?'苗价按只计价，不折算为元/公斤。':'日龄与出栏规格见原文备注。'}`});
 }
 return out;
}

// 搜猪网按省每日一篇：《2026.11.11河北省瘦肉型肉猪(110kg左右)价格》，
// 正文首表为「日均价格 / 去年同期 / 环比 / 同比」，下面还有各市县明细表。
function parseSoozhuProvince(html,source){
 const heading=clean(source.articleTitle||html.match(/<h1[^>]*id=["']title["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]||'').split('|')[0];
 if(!/瘦肉型肉猪/.test(heading))return [];
 const day=heading.match(/(20\d{2})\.(\d{1,2})\.(\d{1,2})/);
 const province=provinces.find(p=>heading.includes(p))||'';
 if(!day||!province)return [];
 const published_on=`${day[1]}-${day[2].padStart(2,'0')}-${day[3].padStart(2,'0')}`;
 const num=value=>{const n=Number(String(value||'').replace(/[^\d.]/g,''));return Number.isFinite(n)&&n>0?n:null;};
 let price=null,lastYear=null;
 for(const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
  const rows=[...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(tr=>[...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell=>clean(cell[1])));
  if(!rows.length||!rows[0].some(cell=>cell.includes('日均价格')))continue;
  // 表头与数据行列数并不对齐（“环比”列只输出一个 %），只认第一格价格与第二格去年同期。
  price=num((rows[1]||[])[0]); lastYear=num((rows[1]||[])[1]);
  if(price)break;
 }
 if(!price)return [];
 const breed='瘦肉型肉猪(110kg左右)';
 const market={breed,region:province,spec:'出栏活猪 · 110 kg 左右',unit:'元/公斤',stage:'活畜',price_low:price,price_high:price,price_mid:price,unit_norm:'元/公斤',price_norm_mid:price,price_norm_low:price,price_norm_high:price,previous:lastYear};
 return [{title:`猪·${province} 瘦肉型肉猪出栏价`,url:source.url,published_on,price_text:`${price} 元/公斤`,region_text:province,category:'猪',market,
  details:`原文：${province}瘦肉型肉猪（110 kg 左右）出栏日均价 ${price} 元/公斤${lastYear?`，去年同期 ${lastYear} 元/公斤`:''}。生猪出栏价不等于白条肉或分割品价格，不与供货均价混算。`}];
}
// 搜猪网猪价频道列表页：当日每省一篇，按标题抓出可以逐篇取正文的文章地址。
export function soozhuArticles(listHtml,base='https://www.soozhu.com/c/zhujiage/'){
 const out=[],seen=new Set();
 for(const m of listHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
  const href=attr(m[1],'href');if(!href)continue;
  let url;try{url=new URL(href,base).href;}catch{continue;}
  if(!/^https:\/\/www\.soozhu\.com\/article\/\d+\/$/.test(url))continue;
  const title=clean(attr(m[1],'title')||m[2]);
  if(!/瘦肉型肉猪/.test(title)||seen.has(url))continue;
  seen.add(url);out.push({url,title});
 }
 return out;
}

// ---- 供货类来源（可核实入库）：只收「有具体卖家 + 明确标价」的公开条目 ----
// 共同红线：绝不提取商户联系人、电话、微信（AGENTS.md 第 5 节，有测试守着）。

// 报价单位必须能折算成元/kg 才收。元/个、元/箱、元/件 与毛重不可比，
// 收了只会让「核实入库」录进一条无法比较的价格，所以直接丢弃。
const NORMALIZED_UNIT=unit=>{
 const u=String(unit||'').replace(/\s/g,'');
 const hit=u.match(/元\s*\/\s*(公斤|千克|斤|吨)/);
 if(!hit)return '';
 return `元/${hit[1]==='千克'?'公斤':hit[1]}`;
};

// 供货站的标题常被卖家塞进电话（「白条鹅 13800138000」）。
// 标题会进数据库、也会显示在线索表里，所以入库前必须把号码本身抹掉，
// 只留产品描述。座机一并处理，避免只挡手机号留后门。
const stripContact=value=>clean(String(value||'')
 .replace(/1[3-9]\d{9}/g,' ')
 .replace(/0\d{2,3}[-\s]?\d{7,8}/g,' ')
 .replace(/[（(]\s*[)）]/g,'')
 .replace(/\s{2,}/g,' ')
 .trim());

// 惠农网供应列表页（Vue 服务端渲染），一页 20 条。
// 结构：<div class="supply-item"> → <a href="/gongying/数字/"> → 价格 / 标题 / 店铺 / 城市 / 成交量
export function parseCnhnb(html,hint=''){
 const out=[];
 for(const block of String(html).split(/<div class="supply-item"[^>]*>/).slice(1)){
  const path=attr(block,'href');
  if(!path||!/^\/gongying\/\d+\/$/.test(path))continue;
  const price=block.match(/<span class="sp1"[^>]*>([\d.]+)<\/span>\s*([^<]*)/);
  if(!price)continue;
  const unit=NORMALIZED_UNIT(price[2]);
  if(!unit)continue;
  const title=stripContact(block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1]||'');
  if(!title)continue;
  const category=inferCategory(title)||hint;
  if(!category)continue;
  const region=clean(block.match(/<div class="r-shop-btm"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'');
  const shop=stripContact(block.match(/<a href="\/homepage\/\d+\/"[^>]*>([\s\S]*?)<\/a>/)?.[1]||'');
  const turnover=clean(block.match(/<div class="turnover"[^>]*>([\s\S]*?)<\/div>/)?.[1]||'');
  // 列表页不发布日期，抓取日即最新快照日；真实发布日需打开原文核对。
  out.push({
   title,
   url:`https://www.cnhnb.com${path}`,
   published_on:null,
   price_text:`${price[1]}${unit}`,
   region_text:region,
   category,
   details:`原文标价：${price[1]}${unit}；起批量与规格待打开原文核对。店铺：${shop||'未注明'}；${turnover?`${turnover}；`:'交易记录未公开；'}列表页不提供发布日期，以抓取日为准。`,
  });
 }
 return out;
}

// 顺企网（11467）分类黄页里的产品条目。
// 结构：<li><span class="plistimg"> → <dl> → dt 标题 / 报价 ￥金额/单位 / 公司 + 地区
// ⚠ 该页含 <div class="btn-mobile">手机号</div>，一律不读。
export function parse11467(html){
 const out=[];
 for(const block of String(html).split(/<li>\s*<span class="plistimg"/).slice(1)){
  const url=block.match(/href="(https:\/\/product\.11467\.com\/info\/\d+\.htm)"/)?.[1];
  if(!url)continue;
  const title=stripContact(block.match(/<dt><a[^>]*>([\s\S]*?)<\/a><\/dt>/)?.[1]||'');
  if(!title)continue;
  const category=inferCategory(title);
  if(!category)continue;
  const money=block.match(/报价<em>￥<span>([\d,.]+)<\/span><\/em>\s*\/\s*([^<\s]*)/);
  if(!money)continue;
  const unit=NORMALIZED_UNIT(`元/${money[2]}`);
  if(!unit)continue;
  const amount=money[1].replace(/,/g,'');
  const company=stripContact(block.match(/<dd><a href="https:\/\/[a-z0-9]+\.11467\.com"[^>]*>([\s\S]*?)<\/a>/)?.[1]||'');
  const region=clean(block.match(/<span class="weizhi">([\s\S]*?)<\/span>/)?.[1]||'');
  out.push({
   title,
   url,
   published_on:null,
   price_text:`${amount}${unit}`,
   region_text:region,
   category,
   details:`原文报价：${amount}${unit}（企业挂牌价，非当日成交价）；规格与起订量待打开原文核对。供货企业：${company||'未注明'}；黄页不提供发布日期。`,
  });
 }
 return out;
}

export function parseDiscovery(html,source) {
 const records=[];
 const published_on=dateIn(html.match(/<h1[^>]*id=["']title["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1])||dateIn(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1])||null;
 if(source.adapter==='cnhnb') {
  records.push(...parseCnhnb(html,urlCategory(source.url)));
 } else if(source.adapter==='qiye11467') {
  records.push(...parse11467(html));
 } else if(source.adapter==='cnfowl-price'||source.adapter==='cnfowl-offer') {
  const rows=source.adapter==='cnfowl-price'?parsePriceTables(html):parseDailyOffer(html);
  for(const row of rows)records.push({...row,published_on:row.published_on||published_on,url:source.url});
 } else if(source.adapter==='roujiaosuo') {
  for(const match of html.matchAll(/<dl\b[^>]*>([\s\S]*?)<\/dl>/gi)) {
   const fields=new Map([...match[1].matchAll(/<dd\b[^>]*class=["']w(\d+)["'][^>]*>([\s\S]*?)<\/dd>/gi)].map(m=>[Number(m[1]),m[2]]));
   if(!fields.has(1)||!fields.has(7))continue;
   const title=clean(fields.get(1)); const url=attr(fields.get(1),'href'); const date=dateIn(clean(fields.get(7)));
   if(!url||!/^https:\/\/www\.roujiaosuo\.com\/sell\/show\/\d+\/$/.test(url)||!date||!inferCategory(title))continue;
   const price_text=clean(fields.get(4)||'');
   if(!/^\d+(?:\.\d+)?\s*元\s*\/\s*(?:公斤|千克|斤|吨)$/.test(price_text))continue;
   records.push({title,url,published_on:date,price_text,region_text:clean(fields.get(6)||''),category:inferCategory(title),details:`原文产地：${clean(fields.get(3)||'未注明')}；原文货量：${clean(fields.get(5)||'未注明')}（不是起订量）；税费、运费、规格及供应商待核实。`});
  }
 } else if(source.adapter==='soozhu-province') {
  records.push(...parseSoozhuProvince(html,source));
 } else if(['cnfowl','nahs'].includes(source.adapter)) {
  for(const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
   const href=attr(m[1],'href');if(!href)continue;
   const url=new URL(href,source.url).href;
   if(source.adapter==='cnfowl'&&!/^https:\/\/www\.cnfowl\.com\/quote\/show-\d+\.html$/.test(url))continue;
   if(source.adapter==='nahs'&&!/^https:\/\/www\.nahs\.org\.cn\/jcyj\/jghq\/\d+\/t\d+_\d+\.htm$/.test(url))continue;
   const title=clean(attr(m[1],'title')||m[2]);if(!title||source.adapter==='cnfowl'&&!/[鸡鸭鹅猪羊牛禽]/.test(title))continue;
   let date=dateIn(title);
   if(!date&&source.adapter==='nahs'){const parts=url.match(/t(20\d{2})(\d{2})(\d{2})_/);if(parts)date=`${parts[1]}-${parts[2]}-${parts[3]}`;}
   records.push({title,url,published_on:date,price_text:'',region_text:'',category:inferCategory(title),details:source.kind==='macro'?'官方监测原文；发布日期与行情采样日可能不同，请打开原文核对。':'行情标题线索；原文可能涉及毛禽、批发均价或禽苗，不计入供货均价。'});
  }
 } else throw new Error('未知公开页面适配器');
 const keyOf=row=>row.market?`${row.url}|${row.title}|${row.price_text}`:row.url;
 const unique=[...new Map(records.map(r=>[keyOf(r),r])).values()].filter(r=>!r.published_on||r.published_on<=dayString());
 if(!unique.length)throw new Error('没有解析到有效记录，页面结构可能变化；未生成报价');
 return unique.slice(0,source.limit||30).map(r=>({...r,id:createHash('sha256').update(r.market?`${source.id}|${r.url}|${r.title}|${r.price_text}`:`${source.id}|${r.url}|${r.published_on}|${r.price_text}`).digest('hex'),source_id:source.id,source_name:source.name,kind:source.kind,status:'pending',fetched_at:new Date().toISOString()}));
}

const BROWSER_HEADERS={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',Accept:'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8','Accept-Language':'zh-CN,zh;q=0.9'};
// 网络类失败重试两次；HTTP 4xx 不重试。错误信息带上 cause 码（ENOTFOUND / ECONNRESET / 证书等），
// 否则 Node 只报 "fetch failed"，无法判断是 DNS、连接还是站点拦截。
async function getHTML(url,attempt=0,extra={}) {
 try{
  const response=await fetch(url,{headers:{...BROWSER_HEADERS,...extra},signal:AbortSignal.timeout(30000)});
  // 429 是站点限流（顺企网常见），等一会儿重试是有意义的；其余 4xx 重试没用。
  if(!response.ok)throw Object.assign(new Error(`HTTP ${response.status}`),{noRetry:response.status!==429,status:response.status});
  const html=await response.text();if(html.length>3_000_000)throw new Error('页面过大');return html;
 }catch(e){
  // 境外节点访问国内站点偶发长时间无响应，多给两次机会并拉长退避。
  if(!e.noRetry&&attempt<3){
   await new Promise(resolve=>setTimeout(resolve,e.status===429?8000*(attempt+1):1500*(attempt+1)));
   return getHTML(url,attempt+1,extra);
  }
  const code=e?.cause?.code||e?.cause?.errno||'';
  throw new Error(code?`${e.message}（${code}）`:e.message);
 }
}
// 日报类来源每天生成新文章，因此先读栏目列表，按标题匹配取当天最新一篇，再抓正文。
function findArticleLink(listHtml,source){
 const pattern=new RegExp(source.match||'.');
 for(const m of listHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
  const href=attr(m[1],'href');if(!href)continue;
  let url;try{url=new URL(href,source.listUrl).href;}catch{continue;}
  if(!/^https:\/\/www\.cnfowl\.com\/(quote|offer)\/show-\d+\.html$/.test(url))continue;
  if(pattern.test(clean(attr(m[1],'title')||m[2])))return url;
 }
 return '';
}
async function loadSourceHTML(source){
 if(!source.listUrl)return {html:await getHTML(source.url,0,source.headers),url:source.url};
 const listHtml=await getHTML(source.listUrl,0,source.headers);
 const article=findArticleLink(listHtml,source);
 if(!article)throw new Error(`列表页未找到“${source.match||source.name}”文章`);
 return {html:await getHTML(article,0,source.headers),url:article};
}
export async function discover({cacheDir='',persistCloud=false}={}) {
 const {sources}=JSON.parse(await readFile(new URL('../collector/web-sources.json',import.meta.url),'utf8'));
 const items=[],runs=[];let errors=0;
 for(const source of sources.filter(s=>s.enabled)) {
  // 多个源指向同一站点的不同栏目，连续请求容易被判为爬虫；每个源之间留一点间隔。
  await new Promise(resolve=>setTimeout(resolve,600));
  try {
   // 搜猪网每天每省一篇，先读频道列表，再逐篇取正文均价；单篇失败不影响其它省份。
   if(source.adapter==='soozhu-province'&&!cacheDir) {
    const articles=soozhuArticles(await getHTML(source.listUrl||source.url)).slice(0,source.limit||20);
    if(!articles.length)throw new Error(`列表页未找到“${source.match||'瘦肉型肉猪'}”文章`);
    const parsed=[];
    for(const article of articles) {
     try { parsed.push(...parseDiscovery(await getHTML(article.url),{...source,url:article.url,articleTitle:article.title})); }
     catch(e) { console.error(`${source.id} ${article.url}: ${e.message}`); }
    }
    if(!parsed.length)throw new Error('各省文章均未解析到有效记录，页面结构可能变化');
    items.push(...parsed);runs.push({source_id:source.id,ok:true,count:parsed.length});
    console.log(`${source.id}: ${parsed.length} 条公开线索（未进入供货均价）`);
    continue;
   }
   // 供货类来源按品类分多页抓取（惠农网 /p/erou、/p/jirou…），页面之间合并去重。
   if(source.listUrls?.length&&!cacheDir) {
    const parsed=[],seen=new Set();
    for(const listUrl of source.listUrls) {
     try {
      for(const row of parseDiscovery(await getHTML(listUrl,0,source.headers),{...source,url:listUrl})) {
       if(seen.has(row.id))continue;
       seen.add(row.id);parsed.push(row);
      }
     } catch(e) { console.error(`${source.id} ${listUrl}: ${e.message}`); }
     // 同一站点连续请求多个分类页，留间隔，避免被判定为爬虫。
     await new Promise(resolve=>setTimeout(resolve,900));
    }
    if(!parsed.length)throw new Error('各分类页均未解析到有效记录，页面结构可能变化');
    items.push(...parsed);runs.push({source_id:source.id,ok:true,count:parsed.length});
    console.log(`${source.id}: ${parsed.length} 条供货线索（可核实入库）`);
    continue;
   }
   const {html,url}=cacheDir?{html:await readFile(`${cacheDir}/${source.id}.html`,'utf8'),url:source.url}:await loadSourceHTML(source);
   const parsed=parseDiscovery(html,{...source,url});items.push(...parsed);runs.push({source_id:source.id,ok:true,count:parsed.length});
   console.log(`${source.id}: ${parsed.length} 条${source.kind==='supply'?'供货线索（可核实入库）':'公开线索（未进入供货均价）'}`);
  }catch(e){errors++;runs.push({source_id:source.id,ok:false,error:e.message});console.error(`${source.id}: ${e.message}`);}
 }
 // 本轮各源状态单独落盘，不与 discovery.json 混在一起。
 // 原因：后面的肉交所导入步骤会重写 discovery.json 的 runs，只剩它自己一条，
 // 导致运行摘要里其余来源全显示成「未执行」，真正的失败源反而看不见。
 // 这份文件只在本机与 Actions 运行期间存在（data/* 不进仓库），不承载业务数据。
 try {
  await mkdir(new URL('../data/', import.meta.url), {recursive:true});
  await writeFile(new URL('../data/discovery-runs.json', import.meta.url),JSON.stringify({fetched_at:new Date().toISOString(),runs},null,2)+'\n');
 } catch(e) { console.error(`本轮来源状态落盘失败：${e.message}`); }
 // 仅发布短标题、链接和明确标价等公开事实，不保存商户联系方式或全文。

 // 某个来源暂时失败时，保留上次该来源的线索，并标记本次失败。
 let previous=[];try{previous=JSON.parse(await readFile(new URL('../data/discovery.json',import.meta.url),'utf8')).items||[];}catch{}
 const ranIds=new Set(runs.map(r=>r.source_id));
 const failed=new Set(runs.filter(r=>!r.ok).map(r=>r.source_id));
 // 本次没有成功覆盖到的来源都保留历史：失败的，以及压根不在本轮源清单里的
 // （例如肉交所四品类由 roujiaosuo-scrape 单独写入，source_id 为 roujiaosuo_cats）。
 const merged=[...items,...previous.filter(i=>!ranIds.has(i.source_id)||failed.has(i.source_id))];
 if(!merged.length&&errors)throw new Error('全部来源失败，保留旧快照');
 await mkdir(new URL('../data/',import.meta.url),{recursive:true});
 await writeFile(new URL('../data/discovery.json',import.meta.url),JSON.stringify({fetched_at:new Date().toISOString(),runs,items:merged},null,2)+'\n');
 if(persistCloud&&process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY&&items.length) {
  // 直接整批插入会被 PostgREST 拒掉（400）：不同来源的字段集合不一致，批量插入要求每行键完全相同。
  // 这里复用 pickLead 过滤非法记录，并给每行补齐全部字段（缺值填空串，日期允许 null）。
  const { pickLead, FIELDS } = await import('./import-leads-to-cloud.mjs');
  const rows = items.map(pickLead).filter(Boolean)
   .map(row => Object.fromEntries(FIELDS.map(field => [field, row[field] ?? (field === 'published_on' ? null : '')])));
  if(!rows.length) throw new Error(`线索写入数据库失败：${items.length} 条记录均不完整（缺标题 / 链接 / 类型）`);
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const endpoint=process.env.SUPABASE_URL.replace(/\/$/,'');
  const headers={apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'};
  let sent=0;
  for(let i=0;i<rows.length;i+=100) {
   const batch=rows.slice(i,i+100);
   const response=await fetch(endpoint+'/rest/v1/collection_items?on_conflict=id',{
    method:'POST',
    // 只补云端没有的线索，绝不覆盖已审核状态。
    headers:{...headers,Prefer:'resolution=ignore-duplicates,return=minimal'},
    body:JSON.stringify(batch),
    signal:AbortSignal.timeout(30000),
   });
   if(!response.ok)throw new Error(`线索写入数据库失败 (${response.status})：${(await response.text()).slice(0,300)}`);
   sent+=batch.length;
  }
  console.log(`[云端] 已写入 ${sent} 条线索（跳过 ${items.length-rows.length} 条不完整记录）`);
 }
 return {count:merged.length,errors};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
 const cacheIndex=process.argv.indexOf('--from-cache');
 discover({cacheDir:cacheIndex>=0?process.argv[cacheIndex+1]:'',persistCloud:process.argv.includes('--cloud')}).then(r=>{if(r.errors)process.exitCode=1;}).catch(e=>{console.error(e.message);process.exitCode=1;});
}
