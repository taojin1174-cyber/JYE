import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePrice,normalizeFreight,latestQuotes,summarize,trend,validateQuote,shiftDay,dayString,csvCell,addMonths,monthsBetween,leadPriceKg,jin,moneyJin,UNIT_LABEL } from '../src/core.js';
import { parseCSV,mapRecord } from '../scripts/collect.mjs';
import { parseDiscovery } from '../scripts/discovery.mjs';
import { matchesLeadCategory } from '../src/core.js';
test('核价筛选跨来源包含多品类标题，未采集到的鹅信息不虚构',()=>{
 assert.equal(matchesLeadCategory({category:'鸡',title:'鸡鸭鹅价格参考'},'鹅'),true);
 assert.equal(matchesLeadCategory({category:'鹅',title:'今日供货'},'鹅'),true);
 assert.equal(matchesLeadCategory({category:'鸡',title:'鸡腿报价'},'鹅'),false);
});
const products=[{id:'a',category:'鸡',spec:'整鸡 · 1 kg/只'},{id:'b',category:'鸡',spec:'整鸡 · 2 kg/只'}];
const quote=(extra={})=>({id:'q',product_id:'a',supplier:'供应商甲',province:'山东',price:10,basis:'factory',source:'manual',status:'approved',quoted_on:'2026-11-09',valid_until:'2026-11-11',created_at:'2026-11-09T08:00:00Z',...extra});
const opts={productId:'a',day:'2026-11-09',days:7,basis:'factory'};
test('北京时间跨月、跨年及单位换算',()=>{
 assert.equal(dayString(new Date('2026-11-08T16:00:00Z')),'2026-11-09');
 assert.equal(shiftDay('2026-01-01',-1),'2025-12-31');
 assert.equal(shiftDay('2026-03-01',-1),'2026-02-28');
 assert.equal(normalizePrice(6.5,'jin'),13);
 assert.equal(normalizePrice(12000,'ton'),12);
 assert.throws(()=>normalizePrice(-1,'kg'));
 assert.throws(()=>normalizePrice('NaN','kg'));
});
test('运费可按斤或吨录入，统一折算成元/kg',()=>{
 assert.equal(normalizeFreight('0.6','kg'),0.6);
 assert.equal(normalizeFreight(80,'ton'),0.08);
 assert.equal(normalizeFreight('950','ton'),0.95);
 assert.equal(normalizeFreight('1.5','jin'),3);
 assert.equal(normalizeFreight('','ton'),null);
 assert.equal(normalizeFreight(null),null);
 assert.throws(()=>normalizeFreight(-1,'kg'));
 assert.throws(()=>normalizeFreight('abc','kg'));
 assert.throws(()=>normalizeFreight(1,'box'));
});
// 2026-12-02：全站单价改按元/市斤录入与展示，库里仍是元/kg，两端换算必须成对。
test('元/kg 与元/市斤互转：展示减半，录入加倍',()=>{
 assert.equal(jin(10),5);
 assert.equal(jin(4.2),2.1);
 assert.equal(jin(0.6),0.3);
 assert.equal(jin(null),null);
 assert.equal(moneyJin(4.2),'2.10');
 assert.equal(normalizePrice(2.1,'jin'),4.2);
 assert.equal(normalizePrice(1900,'ton'),1.9);
 assert.equal(UNIT_LABEL,'元/市斤');
});
test('同规格同口径，只保留周期内最新有效供应商样本',()=>{
 const quotes=[quote(),quote({id:'old',price:50,quoted_on:'2026-11-08'}),quote({id:'pending',supplier:'待审',status:'pending'}),quote({id:'rejected',supplier:'拒绝',status:'rejected'}),quote({id:'expired',supplier:'过期',valid_until:'2026-11-08'}),quote({id:'future',supplier:'未来',quoted_on:'2026-11-10'}),quote({id:'different',supplier:'另一规格',product_id:'b'}),quote({id:'basis',supplier:'含运',basis:'delivered'}),quote({id:'old-period',supplier:'周期外',quoted_on:'2026-10-31',valid_until:'2026-11-15'})];
 assert.deepEqual(latestQuotes(quotes,opts).map(q=>q.id),['q']);
});

test('days=0 表示全部当前有效报价，不再套用近 7 天窗口',()=>{
 const quotes=[quote(),quote({id:'older-but-valid',supplier:'较早但仍有效',quoted_on:'2026-10-31',valid_until:'2026-11-15'})];
 assert.deepEqual(latestQuotes(quotes,{...opts,days:0}).map(q=>q.id).sort(),['older-but-valid','q']);
});

test('规格待核实或空规格的报价保留原记录，但不参与可比样本及历史均价',()=>{
 const definitions=[{id:'unknown',category:'鹅',spec:'冻品 · 规格待核实'},{id:'blank',category:'鹅',spec:''},{id:'verified',category:'鹅',spec:'整鹅 · 3 kg/只'}];
 const records=[quote({id:'u1',product_id:'unknown',supplier:'甲',price:7.5}),quote({id:'u2',product_id:'unknown',supplier:'乙',price:11.6}),quote({id:'blank',product_id:'blank'}),quote({id:'v',product_id:'verified',price:20})];
 const original=structuredClone(records);
 const options={...opts,productId:'',products:definitions};
 assert.deepEqual(latestQuotes(records,options).map(q=>q.id),['v']);
 assert.equal(summarize(latestQuotes(records,{...options,productId:'unknown'})).average,null);
 assert.equal(trend(records,{...options,productId:'unknown'},1)[0].average,null);
 assert.deepEqual(records,original,'不能删除或改写原报价');
});
test('不同供应商和省份保留独立样本，筛选来源和地区',()=>{
 const quotes=[quote(),quote({id:'2',supplier:'供应商乙',province:'河南',price:14,source:'engine'}),quote({id:'3',province:'江苏',price:12})];
 const sample=latestQuotes(quotes,opts);assert.equal(sample.length,3);
 assert.deepEqual(summarize(sample),{count:3,average:12,median:12,min:10,max:14,provinceCount:3,sparse:true});
 assert.equal(latestQuotes(quotes,{...opts,province:'山东'}).length,1);
 assert.equal(latestQuotes(quotes,{...opts,source:'engine'})[0].id,'2');
 assert.equal(summarize([]).average,null);
});
test('同一天后补录的报价覆盖旧记录，日期优先于录入时间',()=>{
 const quotes=[quote(),quote({id:'new',price:11,created_at:'2026-11-09T09:00:00Z'}),quote({id:'backdated',price:3,quoted_on:'2026-11-08',created_at:'2026-11-10T09:00:00Z'})];
 assert.equal(latestQuotes(quotes,opts)[0].id,'new');
 assert.equal(latestQuotes([quote({created_at:'2026-11-09T09:00:00+08:00'}),quote({id:'timezone',created_at:'2026-11-09T02:00:00Z'})],opts)[0].id,'timezone');
});
test('历史走势不使用未来报价，无样本保持空值',()=>{
 const history=trend([quote()],opts,3);
 assert.deepEqual(history.map(v=>v.average),[null,null,10]);
});
test('报价必须具有有效产品、日期、口径及安全链接',()=>{
 assert.equal(validateQuote(quote(),products,'2026-11-09').price,10);
 for(const extra of [{product_id:'unknown'},{quoted_on:'2026-11-10'},{quoted_on:'2026-02-30'},{valid_until:'2026-11-08'},{valid_until:'2026-11-31'},{source_url:'javascript:alert(1)'},{basis:'bad'},{freight:-1},{province:'火星'}])assert.throws(()=>validateQuote(quote(extra),products,'2026-11-09'));
});
test('CSV 正确处理中文、引号、逗号、换行和公式注入',()=>{
 assert.equal(csvCell('=HYPERLINK("bad")'),'"\'=HYPERLINK(""bad"")"');
 assert.equal(csvCell('正常,名称'),'"正常,名称"');
 assert.deepEqual(parseCSV('\uFEFFname,notes\r\n"甲,乙","说""好""\n继续"\r\n'),[{name:'甲,乙',notes:'说"好"\n继续'}]);
 assert.throws(()=>parseCSV('a,b\n"bad'));
});
test('采集记录必须有真实报价日，单位换算且重试去重键稳定',()=>{
 const source={id:'source-a',name:'测试来源',defaults:{product_id:'a',basis:'factory',unit:'jin'},mapping:{supplier:'seller',province:'region',price:'value',quoted_on:'day'}};
 const record={seller:'甲',region:'山东',value:5,day:'2026-01-01'};
 const a=mapRecord(record,source,products);const b=mapRecord(record,source,products);
 assert.equal(a.price,10);assert.equal(a.valid_until,'2026-01-01');assert.equal(a.status,'pending');assert.equal(a.collector_key,b.collector_key);
 assert.throws(()=>mapRecord({...record,day:undefined},source,products));
});
test('公开供货列表只形成线索，库存不误当起订量，不猜税运口径',()=>{
 const html='<dl><dd class="w1"><a href="https://www.roujiaosuo.com/sell/show/123/">鸡腿</a></dd><dd class="w3">中国</dd><dd class="w4">12000 元/吨</dd><dd class="w5">5 吨</dd><dd class="w6">山东潍坊市</dd><dd class="w7">2026-01-01</dd></dl>';
 const source={id:'roujiaosuo',name:'肉交所',adapter:'roujiaosuo',kind:'supply',url:'https://www.roujiaosuo.com/'};
 const [lead]=parseDiscovery(html,source);
 assert.equal(lead.price_text,'12000 元/吨');assert.equal(lead.status,'pending');assert.equal(lead.basis,undefined);assert.equal(lead.supplier,undefined);assert.match(lead.details,/不是起订量/);
 assert.throws(()=>parseDiscovery('<dl>页面已变化</dl>',source));
});
test('市场和官方标题保持参考用途，原文日期不改为抓取日',()=>{
 const [market]=parseDiscovery('<a href="https://www.cnfowl.com/quote/show-123.html" title="2026-01-02 白条鸡参考价">行情</a>',{id:'cnfowl',name:'禽网',adapter:'cnfowl',kind:'market',url:'https://www.cnfowl.com/'});
 assert.equal(market.published_on,'2026-01-02');assert.equal(market.kind,'market');assert.equal(market.price_text,'');
 const [macro]=parseDiscovery('<a href="./jghq/202601/t20260102_123.htm" title="第1周畜产品价格">周报</a>',{id:'nahs',name:'总站',adapter:'nahs',kind:'macro',url:'https://www.nahs.org.cn/jcyj/'});
 assert.equal(macro.published_on,'2026-01-02');assert.equal(macro.kind,'macro');
});
test('有效期按整月推算：跨年正确，月末自动对齐，可反查月数',()=>{
 assert.equal(addMonths('2026-11-12',1),'2026-12-12');
 assert.equal(addMonths('2026-11-12',3),'2027-02-12');
 assert.equal(addMonths('2026-12-15',2),'2027-02-15');
 // 1/31 加一个月落到 2 月末，不能溢出到 3 月。
 assert.equal(addMonths('2026-01-31',1),'2026-02-28');
 assert.equal(addMonths('2028-01-31',1),'2028-02-29');
 assert.equal(monthsBetween('2026-11-12','2026-12-12'),1);
 assert.equal(monthsBetween('2026-11-12','2027-01-12'),2);
 assert.equal(monthsBetween('2026-11-12','2027-02-12'),3);
 // 对不上整月的旧到期日返回 0，由界面保留原值而不是强行改期。
 assert.equal(monthsBetween('2026-11-12','2027-01-13'),0);
 assert.throws(()=>addMonths('',1));
});

test('线索标价原文折算成元/kg 后再比较',()=>{
 assert.equal(leadPriceKg('12.90元/公斤'),12.9);
 assert.equal(leadPriceKg('12.9 元/kg'),12.9);
 // 按斤报价折半换到公斤。
 assert.equal(leadPriceKg('9.80元/斤'),19.6);
 // 按吨报价除一千。
 assert.equal(leadPriceKg('8500元/吨'),8.5);
 // 区间价取中值。
 assert.equal(leadPriceKg('12.20-12.60元/公斤'),12.4);
 // 只认紧贴「元」的数字，标题里的年份不算价格。
 assert.equal(leadPriceKg('2026年11月 白条鹅 15.90元/公斤'),15.9);
 // 按只 / 羽计价与重量单位不可比，返回空值由界面沉底。
 assert.equal(leadPriceKg('18.50元/只'),null);
 assert.equal(leadPriceKg('4.2元/羽'),null);
 assert.equal(leadPriceKg('见原文'),null);
 assert.equal(leadPriceKg(''),null);
});

test('未知或缺失计重单位、负价和倒置区间不能当作元/kg排序',()=>{
 for(const text of ['18 元','18 元/袋','18 元/500g','-18 元/公斤','18-12 元/公斤','18 元/公斤，20 元/斤']) {
  assert.equal(leadPriceKg(text),null,text);
 }
 assert.equal(leadPriceKg('12 元/千克'),12);
 assert.equal(leadPriceKg('12 元/KG'),12);
});
