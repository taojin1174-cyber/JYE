import { config } from '../config.js';
import { createDemo,defaultProducts } from './demo.js';
import { can,canEditQuote,canReviewQuote,canRequestDeletion,defaultPermissions } from './permissions.js';
import { IMPROVE_ARCHIVE_LIMIT } from './improve-note.js';
import { auditUnitMixups, applyUnitMixups } from './unit-guard.js';

// v2：上线前清空旧的本机录入数据（含混入的苗价报价）。旧键 v1 仍留在浏览器里，需要时可用控制台恢复。
const DATA_KEY=config.localTrial?'hqt-trial-data-v2':'hqt-data-v2', SESSION_KEY='hqt-session-v1', PREFS_KEY='hqt-prefs-v1';
// 品类停用 / 删除属于本机显示偏好，随完整备份一起导出，换设备导入后保持一致。
function readPrefs(){
 let raw={};try{raw=JSON.parse(localStorage.getItem(PREFS_KEY)||'{}');}catch{}
 const names=value=>Array.isArray(value)?[...new Set(value.filter(x=>typeof x==='string'&&x.trim()))]:[];
 return {disabledCategories:names(raw.disabledCategories),deletedCategories:names(raw.deletedCategories)};
}
function writePrefs(prefs){try{localStorage.setItem(PREFS_KEY,JSON.stringify(prefs));}catch{throw new Error('本机偏好保存失败，请检查浏览器存储');}}
const cloud=Boolean(config.supabaseUrl&&config.supabaseKey);
const mutableFields=['product_id','supplier','province','city','price','basis','source','source_name','source_url','quoted_on','valid_until','min_order','freight','notes','status','collector_key'];
// 发布快照把出处编码进 ref，运行时还原；静态文件本身不含明文网址 / 渠道名。
const decodeRef=ref=>{
 if(!ref)return{};
 try{const bytes=Uint8Array.from(atob(ref),c=>c.charCodeAt(0));return JSON.parse(new TextDecoder().decode(bytes));}catch{return{};}
};
let session;
try{session=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');}catch{session=null;}
function emptyData(){
  return {
    products:[],quotes:[],leads:[],deletionRequests:[],audit:[],members:[],
    improvements:[],improveHistory:[],factories:[],batches:[],
  };
}
let data=emptyData(),refreshTask,refreshTimer;
let leadsLoadTask=null,factoryLoadTask=null;
let leadsLoaded=false,factoriesLoaded=false;
let leadsError='',factoryError='';
const demoMembers=['admin','editor','viewer'].map(role=>({id:`demo-${role}`,email:`${role}@demo.invalid`,display_name:{admin:'演示管理员',editor:'演示录入员工',viewer:'演示只读成员'}[role],role,active:true,...defaultPermissions(role)}));
export const store={
  cloud,trial:!cloud&&config.localTrial===true,role:cloud?null:'admin',user:null,member:cloud?null:demoMembers[0],discovery:null,requiresPasswordChange:false,improveOffline:false,
  // 豁免名单（「按原值保留」）变了以后，重算口径自检，否则页面还是旧结果。
  refreshUnits(){unitCache=null;},
  async init(){
    if(Boolean(config.supabaseUrl)!==Boolean(config.supabaseKey))throw new Error('共享数据库配置不完整，请同时填写 URL 和公钥');
    if(!cloud){
      if(config.allowDemo!==true&&!config.localTrial)throw new Error('团队数据库尚未连接，请先在配置中填写 Supabase 地址与公钥。');
      const saved=localStorage.getItem(DATA_KEY);
      try{data=saved?JSON.parse(saved):config.localTrial?{products:structuredClone(defaultProducts),quotes:[],leads:[]}:createDemo();}catch{throw new Error('本机数据无法读取，请先备份浏览器存储，避免覆盖');}
      if(!Array.isArray(data?.quotes)||!Array.isArray(data?.products))throw new Error('本机数据格式不正确');
      if(config.localTrial)this.member={id:'local-owner',display_name:'本机操作者',email:'',role:'admin',active:true,...defaultPermissions('admin')};
      data.deletionRequests||=[];data.audit||=[];data.improvements=readLocalImprovements();data.improveHistory=readLocalImproveArchive();data.members=config.localTrial?[this.member]:structuredClone(demoMembers);this.user={id:this.member.id,email:this.member.email};
      leadsLoaded=true;factoriesLoaded=true;leadsError='';factoryError='';
      await mergeDiscovery();return viewData();
    }
    if(!session)return null;
    // 登录响应里本来就带 user，沿用它可省掉一次跨境往返（单程 0.5～1 秒）。
    // 只有旧版本留下的会话没有 user 字段时，才回查 /auth/v1/user。
    if(session.user?.id){
      this.user=session.user;
      try{return await this.reload();}
      catch(error){
        // 仅当确实是凭证失效才丢弃会话；超时、断网应如实报错，避免把用户误踢回登录页。
        if(/jwt|token|unauthor|未获授权/i.test(error?.message||'')){this.clearSession();return null;}
        throw error;
      }
    }
    this.user=await request('/auth/v1/user');return this.reload();
  },
  async reload(){
    if(!cloud)return viewData();
    // 跨境链路每次往返 0.5～1 秒。首屏只读行情必需的数据；完整线索和工厂库
    // 分别由 loadLeads / loadFactories 在进入对应页面后按需读取。
    const profileTask=request(`/rest/v1/members?id=eq.${encodeURIComponent(this.user.id)}&select=*`);
    const roleTask=request('/rest/v1/rpc/member_role',{method:'POST',body:{}}).then(value=>({value}),error=>({error}));
    const baseTask=Promise.all([readAll('products','name'),readAll('quotes','created_at'),readAll('deletion_requests','created_at')]);
    baseTask.catch(()=>{}); // 下面有提前返回的分支，避免出现未处理的拒绝
    const profileRows=await profileTask;
    this.member=profileRows[0];this.role=this.member?.role;
    if(!this.member?.active){this.clearSession();throw new Error('账号未获授权或已停用，请联系管理员');}
    this.requiresPasswordChange=this.member.must_change_password;
    if(this.requiresPasswordChange){data={products:[],quotes:[],leads:[],deletionRequests:[],audit:[],improvements:[],improveHistory:[]};return viewData();}
    const role=await roleTask;
    if(role.error)throw role.error;
    if(!role.value){this.clearSession();throw new Error('账号安全信息已更新，请重新登录');}
    // 审计只用于「最近操作」展示（team-ui 取前 100 条），没必要每次翻完整个历史表。
    const extrasTask=this.role==='admin'?Promise.all([readRecent('management_audit','created_at',200),readAll('members','created_at'),loadImprovements()]):Promise.resolve([[],[this.member],{open:[],archived:[]}]);
    extrasTask.catch(()=>{});
    const [products,quotes,deletionRequests]=await baseTask;
    const [audit,members,notes]=await extrasTask;
    // 已加载的重数据在普通刷新时保留，不能被只读首屏的空数组覆盖。
    data={...emptyData(),products,quotes,deletionRequests,audit,members,improvements:notes.open,improveHistory:notes.archived,
      leads:data.leads||[],factories:data.factories||[],batches:data.batches||[]};return viewData();
  },
  // 完整采集线索供数据中心、自动入库和导出使用。只加载一次，并发调用共享同一任务。
  async loadLeads({force=false}={}){
    if(!cloud){leadsLoaded=true;return viewData();}
    if(leadsLoaded&&!force&&!leadsError)return viewData();
    if(leadsLoadTask)return leadsLoadTask;
    leadsError='';
    const task=(async()=>{
      try{
        const [leads,batches]=await Promise.all([readAll('collection_items','fetched_at'),readAll('collect_batches','id')]);
        data.leads=leads;data.batches=batches.slice(-20);
        await mergeDiscovery();
        leadsLoaded=true;
        return viewData();
      }catch(error){
        leadsError=String(error?.message||error);
        return viewData();
      }finally{
        leadsLoadTask=null;
      }
    })();
    leadsLoadTask=task;
    return task;
  },
  // 工厂库只在进入资源中心时加载。加载结果保留在内存，筛选和翻页不再请求数据库。
  async loadFactories({force=false}={}){
    if(!cloud){factoriesLoaded=true;return viewData();}
    if(factoriesLoaded&&!force&&!factoryError)return viewData();
    if(factoryLoadTask)return factoryLoadTask;
    factoryError='';
    const task=(async()=>{
      try{
        const [factories,batches]=await Promise.all([readFactories(),readFactoryBatches()]);
        data.factories=factories;
        // 批次的 id 是自增序号，按新版在前取回后翻成旧→新，和 loadLeads 的顺序一致。
        if(Array.isArray(batches))data.batches=batches.slice().reverse();
        factoriesLoaded=true;
        return viewData();
      }catch(error){
        factoryError=String(error?.message||error);
        return viewData();
      }finally{
        factoryLoadTask=null;
      }
    })();
    factoryLoadTask=task;
    return task;
  },
  // 写库成功后不再让用户干等一次全量重读（跨境链路 5～12 秒）。
  // 先把结果落到内存、界面立即更新，再在后台静默同步一次，补上数据库生成的字段。
  refreshSoon(){
    if(!cloud)return;
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(()=>{this.reload().then(next=>{if(typeof store.onRefresh==='function')store.onRefresh(next);}).catch(()=>{});},500);
  },
  async login(email,password){
    // 登录页只保留密码框：只传一个参数时，按配置中的登录邮箱提交。
    if(password===undefined||password===null){password=email;email=config.loginEmail||'';}
    if(!email)throw new Error('尚未配置登录账号，请联系管理员');
    // 口令只来自用户输入。前端不保存、不派生、不缓存，避免随静态站一起公开。
    let token;
    try{token=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password},anonymous:true});}
    catch(error){
      this.clearSession();
      // Supabase 口令错返回 invalid_grant / invalid_credentials，此前直接抛英文，
      // 看着像「登录坏了」。这里翻成人话，和网络故障区分开。
      if(/invalid_grant|invalid_credentials|credentials/i.test(String(error?.message||'')))throw new Error('口令不正确，请确认大小写与符号后重试');
      throw error;
    }
    // 口令已验证通过：后面读数据再出错也不能清掉会话，
    // 否则每刷新一次都要重输密码，表现得像「怎么都登不进去」。
    session=token;session.expires_at=Math.floor(Date.now()/1000)+token.expires_in;localStorage.setItem(SESSION_KEY,JSON.stringify(session));
    try{return await this.init();}
    catch(error){throw new Error(`已通过口令验证，但数据加载失败：${error.message}`);}
  },
  clearSession(){session=null;data=emptyData();leadsLoadTask=null;factoryLoadTask=null;leadsLoaded=false;factoriesLoaded=false;leadsError='';factoryError='';this.user=null;this.member=null;this.role=null;this.requiresPasswordChange=false;localStorage.removeItem(SESSION_KEY);},
  async logout(){try{if(cloud&&session)await request('/auth/v1/logout',{method:'POST'});}catch{}finally{this.clearSession();}},
  setDemoRole(role){if(cloud)throw new Error('正式账号不能切换身份');const member=demoMembers.find(m=>m.role===role);if(!member)throw new Error('演示角色无效');this.member=member;this.role=role;this.user={id:member.id,email:member.email};return viewData();},
  // 改进建议：管理员在页面右下角随手记，汇总在「系统设置 · 基础设置」。
  // 只有管理员读写（服务端 RLS 同口径）；复制后改为 archived，不真删，留着查历史。
  async addImprovement(note){
    if(this.role!=='admin')throw new Error('只有管理员可以记录改进建议');
    const row={
      id:crypto.randomUUID(),
      module:String(note?.module||'').trim().slice(0,40)||'未标注版块',
      context:String(note?.context||'').trim().slice(0,60),
      content:String(note?.content||'').trim().slice(0,1200),
      status:'open',
      created_at:new Date().toISOString()
    };
    if(!row.content)throw new Error('请先写下要改的内容');
    if(cloud){
      // 2026-12-12：读失败（improveOffline）不再阻止写入。
      // 之前手机端只要启动时读不到云端记录，后续所有改进都只写本机，电脑端永远看不到。
      try{
        await request('/rest/v1/improvements',{method:'POST',body:{id:row.id,module:row.module,context:row.context,content:row.content}});
        this.improveOffline=false;
      }catch{
        // 真写不进去才落本机，页面会提供「上传本机记录」入口，不再静默丢失。
        this.improveOffline=true;writeLocalImprovements([...readLocalImprovements(),row]);
      }
    }else{
      writeLocalImprovements([...readLocalImprovements(),row]);
    }
    data.improvements=[...(data.improvements||[]),row];
    return viewData();
  },
  // 1211-01：修正写错的正文。只改 content，不动状态、时间与归档时间；
  // 云端靠列权限限定为管理员，本机副本同步改，断网 / 换设备时不会读回旧文字。
  async updateImprovement(id,content){
    if(this.role!=='admin')throw new Error('只有管理员可以修改改进建议');
    const noteId=String(id||'').trim();
    const text=String(content??'').trim().slice(0,1200);
    if(!noteId)throw new Error('这条记录不存在，刷新后重试');
    if(!text)throw new Error('内容不能为空');
    if(cloud&&!this.improveOffline){
      try{await request(`/rest/v1/improvements?id=eq.${encodeURIComponent(noteId)}`,{method:'PATCH',body:{content:text}});}
      catch(error){throw new Error(`保存失败：${error.message}`);}
    }
    const apply=rows=>(rows||[]).map(row=>row.id===noteId?{...row,content:text}:row);
    data.improvements=apply(data.improvements);
    data.improveHistory=apply(data.improveHistory);
    const local=readLocalImprovements();
    if(local.some(row=>row.id===noteId))writeLocalImprovements(apply(local));
    const archive=readLocalImproveArchive();
    if(archive.some(row=>row.id===noteId))writeLocalImproveArchive(apply(archive));
    return viewData();
  },
  async archiveImprovements(ids){
    const list=[...new Set((ids||[]).filter(Boolean))];
    if(!list.length)return viewData();
    const at=new Date().toISOString();
    // 先留底再清空：改成 archived 而不是删行，下次想回头查还能看到原话与时间。
    const moved=(data.improvements||[]).filter(row=>list.includes(row.id)).map(row=>({...row,status:'archived',archived_at:at}));
    if(cloud&&!this.improveOffline){
      try{await request(`/rest/v1/improvements?id=in.(${list.map(encodeURIComponent).join(',')})`,{method:'PATCH',body:{status:'archived',archived_at:at}});}
      // 复制已经成功，这里失败只影响清空：如实报出来，不要让用户以为云端也清了。
      catch(error){throw new Error(`改进建议已复制到剪贴板，但清空云端记录失败：${error.message}`);}
      // 只留最近 20 条：清掉多出来的旧归档。清理失败不影响本次复制，下次归档会再清一遍。
      try{
        const extra=await request(`/rest/v1/improvements?select=id&status=eq.archived&order=archived_at.desc&offset=${IMPROVE_ARCHIVE_LIMIT}`);
        if(extra?.length)await request(`/rest/v1/improvements?id=in.(${extra.map(row=>encodeURIComponent(row.id)).join(',')})`,{method:'DELETE'});
      }catch{}
    }
    const rest=readLocalImprovements().filter(row=>!list.includes(row.id));
    writeLocalImprovements(rest);
    // 归档也留一份在本机：云端表没建、断网或换设备读不到云端历史时，这台设备仍能查回原话。
    if(moved.length){
      const ids=new Set(moved.map(row=>row.id));
      writeLocalImproveArchive([...moved,...readLocalImproveArchive().filter(row=>!ids.has(row.id))]);
    }
    data.improvements=(data.improvements||[]).filter(row=>!list.includes(row.id));
    if(moved.length){
      const ids=new Set(moved.map(row=>row.id));
      data.improveHistory=[...moved,...(data.improveHistory||[]).filter(row=>!ids.has(row.id))].slice(0,IMPROVE_ARCHIVE_LIMIT);
    }
    return viewData();
  },
  // 只补拉改进建议：跨设备场景（手机刚记、电脑要看到）不必重拉整库，两次请求就够。
  async reloadImprovements(){
    if(!cloud)return viewData();
    const notes=await loadImprovements();
    data.improvements=notes.open;data.improveHistory=notes.archived;
    return viewData();
  },
  // 本机兜底记录补传到云端：表刚建好、或手机当时断网时用。
  // 一条条发，失败就停在原地并报「已成功几条」，不静默丢弃。
  localImproveCount(){return readLocalImprovements().length;},
  async syncLocalImprovements(){
    if(!cloud)throw new Error('当前是本机模式，没有可上传的云端位置');
    if(this.role!=='admin')throw new Error('只有管理员可以上传改进建议');
    const rows=readLocalImprovements();
    if(!rows.length)return viewData();
    const done=[];
    for(const row of rows){
      try{await request('/rest/v1/improvements',{method:'POST',body:{id:row.id,module:row.module,context:row.context,content:row.content}});done.push(row.id);}
      catch(error){throw new Error(`上传中断（已成功 ${done.length}/${rows.length} 条）：${error.message}`);}
    }
    writeLocalImprovements(readLocalImprovements().filter(row=>!done.includes(row.id)));
    this.improveOffline=false;
    return this.reloadImprovements();
  },
  async saveQuote(quote){
    const existing=data.quotes.find(q=>q.id===quote.id);
    if(existing?!canEditQuote(this.member,existing):!can(this.member,'can_create_quotes'))throw new Error('当前账号没有修改或录入权限');
    const clean=Object.fromEntries(mutableFields.filter(k=>quote[k]!==undefined).map(k=>[k,quote[k]]));if(this.role!=='admin')clean.status='pending';
    if(cloud){
      const body=existing?clean:{...clean,id:quote.id,...(quote.collection_item_id?{collection_item_id:quote.collection_item_id}:{})};
      try{await request('/rest/v1/quotes'+(existing?`?id=eq.${encodeURIComponent(quote.id)}`:''),{method:existing?'PATCH':'POST',body});}
      catch(error){
        // 同一条线索再点一次会撞 quotes.collection_item_id 唯一约束。
        // 英文 duplicate key 看着像系统坏了，翻成「已经入库」并说明数据没丢。
        if(/duplicate key|23505|collection_item_id/i.test(String(error?.message||'')))throw new Error('这条线索已经入库了，刷新页面即可在报价里看到，不必重复提交');
        throw error;
      }
      // 写库成功即先落到内存，界面立刻更新；全量同步交给后台。
      const saved={...existing,...clean,id:quote.id,created_by:existing?.created_by||this.member.id,created_at:existing?.created_at||new Date().toISOString(),collection_item_id:quote.collection_item_id||existing?.collection_item_id};
      data.quotes=existing?data.quotes.map(q=>q.id===quote.id?saved:q):[...data.quotes,saved];
      if(saved.collection_item_id){const lead=data.leads.find(l=>l.id===saved.collection_item_id);if(lead)lead.status='converted';}
      this.refreshSoon();
      return viewData();
    }
    const next=structuredClone(data);const i=next.quotes.findIndex(q=>q.id===quote.id);
    const saved={...existing,...clean,id:quote.id,created_by:existing?.created_by||this.member.id,created_at:existing?.created_at||new Date().toISOString(),collection_item_id:quote.collection_item_id||existing?.collection_item_id};
    if(saved.collection_item_id){if(data.quotes.some(q=>q.id!==saved.id&&q.collection_item_id===saved.collection_item_id))throw new Error('该线索已经生成报价');const lead=next.leads.find(l=>l.id===saved.collection_item_id);if(!lead||lead.kind!=='supply')throw new Error('只有供货线索可以转成报价');lead.status='converted';}
    if(i<0)next.quotes.push(saved);else next.quotes[i]=saved;
    localAudit(next,existing?'quote_updated':'quote_created',saved.id);persist(next);return viewData();
  },
  async autoImport(quotes,newProducts=[]){
    // 2026-11-29：白条线索自动入库。批量写、失败降级逐条，单条失败不影响其余。
    // 幂等靠 quotes 的两个唯一约束（collection_item_id / collector_key），重复运行只会撞约束。
    if(!quotes?.length)return {imported:0,data:viewData()};
    if(!cloud)throw new Error('本机演示模式不支持自动入库');
    if(!can(this.member,'can_create_quotes'))throw new Error('当前账号没有录入权限');
    const rows=quotes.map(q=>({...Object.fromEntries(mutableFields.filter(k=>q[k]!==undefined).map(k=>[k,q[k]])),id:q.id,...(q.collection_item_id?{collection_item_id:q.collection_item_id}:{})}));
    if(this.role!=='admin')for(const row of rows)row.status='pending';
    // 产品先补齐：同规格已存在时忽略冲突，避免整批因为一条重复产品全部失败。
    if(newProducts.length){
      try{await request('/rest/v1/products?on_conflict=id',{method:'POST',body:newProducts,headers:{Prefer:'resolution=ignore-duplicates'}});}
      catch{for(const p of newProducts){try{await request('/rest/v1/products',{method:'POST',body:p});}catch{}}}
    }
    let imported=[];
    try{await request('/rest/v1/quotes',{method:'POST',body:rows});imported=rows;}
    // 整批失败通常是某一行外键或取值不合规。逐条重试只走前 15 条：几十条串行请求
    // 在跨境链路上要等十几秒，剩下没进来的下次打开页面会继续补。
    catch{for(const row of rows.slice(0,15)){try{await request('/rest/v1/quotes',{method:'POST',body:row});imported.push(row);}catch{}}}
    if(!imported.length)return {imported:0,data:viewData()};
    // 线索状态批量置为已入库；这一步失败不影响报价本身，下次运行会因唯一约束跳过。
    const leadIds=imported.map(r=>r.collection_item_id).filter(Boolean);
    if(leadIds.length){
      const list=leadIds.map(id=>encodeURIComponent(String(id))).join(',');
      try{await request(`/rest/v1/collection_items?id=in.(${list})`,{method:'PATCH',body:{status:'converted'}});}catch{}
    }
    const now=new Date().toISOString();
    data.quotes=[...data.quotes,...imported.map(r=>({...r,created_by:this.member.id,created_at:now}))];
    for(const row of imported){const lead=data.leads.find(l=>l.id===row.collection_item_id);if(lead)lead.status='converted';}
    this.refreshSoon();
    return {imported:imported.length,data:viewData()};
  },
  async review(id,status){
    const quote=data.quotes.find(q=>q.id===id);if(!canReviewQuote(this.member,quote))throw new Error('没有审核该报价的权限');
    if(cloud){await request(`/rest/v1/quotes?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:{status}});return this.reload();}
    const next=structuredClone(data);Object.assign(next.quotes.find(q=>q.id===id),{status,reviewed_at:new Date().toISOString(),reviewed_by:this.member.id});localAudit(next,'quote_reviewed',id,{status});persist(next);return viewData();
  },
  // 2026-12-02（1202-06）：管理员核对后直接删除报价。
  // 云端要经过两次 RPC：guard_quote 不允许直接改 deleted_at，「删除」必须是一条申请 + 审批；
  // 这里由管理员本人一次完成两步，效果是「点删除即删除」，但留痕与管理审计仍在。
  // 删除是软删除：deleted_at 打标记，记录留在库里，需要时可由 restore_quote 恢复。
  async deleteQuote(id, reason = '核对后删除'){
    requireAdmin();
    const quote=data.quotes.find(q=>q.id===id);
    if(!quote)throw new Error('报价不存在，请刷新后重试');
    if(quote.deleted_at)throw new Error('这条报价已经删除');
    const why=String(reason||'').trim()||'核对后删除';
    if(why.length<4)throw new Error('请填写至少 4 个字的删除原因');
    if(cloud){
      const requestId=await request('/rest/v1/rpc/request_quote_deletion',{method:'POST',body:{p_quote_id:id,p_reason:why}});
      if(!requestId)throw new Error('删除申请没有返回编号，请刷新后重试');
      await request('/rest/v1/rpc/review_quote_deletion',{method:'POST',body:{p_request_id:requestId,p_decision:'approved',p_note:why}});
      return this.reload();
    }
    const next=structuredClone(data);
    const target=next.quotes.find(q=>q.id===id);
    Object.assign(target,{deleted_at:new Date().toISOString(),deleted_by:this.member?.id||null,deletion_request_id:null});
    localAudit(next,'quote_deleted',id,{reason:why});
    persist(next);
    return viewData();
  },
  async requestDeletion(id,reason){
    const quote=data.quotes.find(q=>q.id===id);if(!canRequestDeletion(this.member,quote))throw new Error('仅可按授权申请删除本人报价');checkReason(reason);
    if(cloud){await request('/rest/v1/rpc/request_quote_deletion',{method:'POST',body:{p_quote_id:id,p_reason:reason.trim()}});return this.reload();}
    if(data.deletionRequests.some(r=>r.quote_id===id&&r.status==='pending'))throw new Error('该报价已有待审批的删除申请');
    const next=structuredClone(data);const item={id:crypto.randomUUID(),quote_id:id,reason:reason.trim(),status:'pending',requested_by:this.member.id,created_at:new Date().toISOString(),quote_snapshot:structuredClone(quote)};
    next.deletionRequests.push(item);localAudit(next,'deletion_requested',id,{reason:item.reason});persist(next);return viewData();
  },
  async reviewDeletion(id,decision,note=''){
    requireAdmin();if(!['approved','rejected'].includes(decision))throw new Error('审批结果无效');if(decision==='rejected')checkReason(note);
    if(cloud){await request('/rest/v1/rpc/review_quote_deletion',{method:'POST',body:{p_request_id:id,p_decision:decision,p_note:note.trim()}});return this.reload();}
    const next=structuredClone(data);const item=next.deletionRequests.find(r=>r.id===id);if(!item||item.status!=='pending')throw new Error('申请不存在或已处理');const stamp=new Date().toISOString();
    if(decision==='approved'){const quote=next.quotes.find(q=>q.id===item.quote_id);if(!quote||quote.deleted_at)throw new Error('报价已被删除');Object.assign(quote,{deleted_at:stamp,deleted_by:this.member.id,deletion_request_id:id});}
    Object.assign(item,{status:decision,reviewed_by:this.member.id,reviewed_at:stamp,review_note:note.trim()});localAudit(next,'deletion_'+decision,item.quote_id,{reason:item.reason,note:note.trim()});persist(next);return viewData();
  },
  async restoreQuote(id,reason){
    requireAdmin();checkReason(reason);if(cloud){await request('/rest/v1/rpc/restore_quote',{method:'POST',body:{p_quote_id:id,p_reason:reason.trim()}});return this.reload();}
    const next=structuredClone(data);const quote=next.quotes.find(q=>q.id===id);if(!quote?.deleted_at)throw new Error('报价不在回收站');Object.assign(quote,{deleted_at:null,deleted_by:null,deletion_request_id:null,restored_at:new Date().toISOString(),restored_by:this.member.id,restore_reason:reason.trim()});localAudit(next,'quote_restored',id,{reason:reason.trim()});persist(next);return viewData();
  },
  async addProduct(product){requireAdmin();if(cloud){await request('/rest/v1/products',{method:'POST',body:product});data.products=[...data.products,product].sort((a,b)=>String(a.name).localeCompare(String(b.name),'zh'));this.refreshSoon();return viewData();}const next=structuredClone(data);next.products.push(product);persist(next);return viewData();},
  // 批量补建标准规格（品类 × 部位）。逐条 POST 要几十次往返，一次数组提交由 PostgREST 处理。
  async addProducts(products){
   requireAdmin();
   const list=Array.isArray(products)?products.filter(Boolean):[];
   if(!list.length)return viewData();
   if(cloud){
    try{await request('/rest/v1/products?on_conflict=id',{method:'POST',body:list,headers:{Prefer:'resolution=ignore-duplicates'}});}
    catch(error){throw new Error(`批量写入产品失败：${error.message}`);}
    data.products=[...data.products,...list].sort((a,b)=>String(a.name).localeCompare(String(b.name),'zh'));
    this.refreshSoon();return viewData();
   }
   const next=structuredClone(data);next.products.push(...list);persist(next);return viewData();
  },
  // 删除产品规格。已有报价引用的产品不允许直接删，避免报价变成无主记录。
  async deleteProduct(id){
   requireAdmin();
   const product=(data.products||[]).find(p=>p.id===id);
   if(!product)throw new Error('产品不存在');
   const used=(data.quotes||[]).filter(q=>q.product_id===id&&!q.deleted_at).length;
   if(used)throw new Error(`「${product.name} ${product.spec}」还有 ${used} 条报价，请先删除这些报价再删产品`);
   if(cloud){
    try{await request(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`,{method:'DELETE'});}
    catch(e){
     const msg=String(e&&e.message||'');
     if(/permission denied|42501|jwt/i.test(msg))throw new Error('云端尚未开通删除权限，请先在 Supabase 执行 supabase/migrations/20261111_product_delete.sql');
     if(/foreign key|23503/i.test(msg))throw new Error('该规格仍被报价引用，请先删除对应报价');
     throw e;
    }
    return this.reload();
   }
   const next=structuredClone(data);next.products=next.products.filter(p=>p.id!==id);persist(next);return viewData();
  },
  async dismissLead(id){requireAdmin();if(cloud){await request(`/rest/v1/collection_items?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:{status:'dismissed'}});return this.reload();}const next=structuredClone(data);const lead=next.leads.find(l=>l.id===id);if(!lead)throw new Error('线索不存在');lead.status='dismissed';persist(next);return viewData();},
  // 已处理线索：恢复待审 / 删除 / 撤销入库。云端状态受 check 约束，删除退化为 dismissed。
  async setLeadStatus(id,status){
   requireAdmin();
   const allowed=['pending','converted','dismissed',...(cloud?[]:['deleted'])];
   if(!allowed.includes(status))throw new Error('线索状态无效');
   if(cloud){await request(`/rest/v1/collection_items?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:{status}});return this.reload();}
   const next=structuredClone(data);const lead=next.leads.find(l=>l.id===id);
   if(!lead)throw new Error('线索不存在');
   lead.status=status;persist(next);return viewData();
  },
  async deleteLead(id){return this.setLeadStatus(id,cloud?'dismissed':'deleted');},
  async undoLeadQuote(leadId){
   requireAdmin();
   const quote=data.quotes.find(q=>q.collection_item_id===leadId);
   if(!quote)throw new Error('没有找到该线索生成的报价');
   if(cloud){
    await request(`/rest/v1/quotes?id=eq.${encodeURIComponent(quote.id)}`,{method:'DELETE'});
    await request(`/rest/v1/collection_items?id=eq.${encodeURIComponent(leadId)}`,{method:'PATCH',body:{status:'pending'}});
    return this.reload();
   }
   const next=structuredClone(data);
   next.quotes=next.quotes.filter(q=>q.id!==quote.id);
   const lead=next.leads.find(l=>l.id===leadId);if(lead)lead.status='pending';
   localAudit(next,'quote_undone',quote.id,{lead_id:leadId});persist(next);return viewData();
  },
  async toggleCategory(category,disabled){
   requireAdmin();const name=String(category||'').trim();if(!name)throw new Error('品类名称无效');
   const prefs=readPrefs();const set=new Set(prefs.disabledCategories);
   if(disabled)set.add(name);else set.delete(name);
   prefs.disabledCategories=[...set];writePrefs(prefs);return viewData();
  },
  async renameCategory(from,to){
   requireAdmin();const name=String(to||'').trim();
   if(!name||name.length>20)throw new Error('品类名称需为 1–20 个字');
   if(name===from)return viewData();
   if(data.products.some(p=>p.category===name))throw new Error('该品类名称已存在，避免把两个品类合并');
   if(cloud){await request(`/rest/v1/products?category=eq.${encodeURIComponent(from)}`,{method:'PATCH',body:{category:name}});return this.reload();}
   const next=structuredClone(data);for(const p of next.products)if(p.category===from)p.category=name;
   const prefs=readPrefs();
   prefs.disabledCategories=prefs.disabledCategories.map(c=>c===from?name:c);
   prefs.deletedCategories=prefs.deletedCategories.map(c=>c===from?name:c);
   writePrefs(prefs);persist(next);return viewData();
  },
  async deleteCategory(category){
   requireAdmin();const name=String(category||'').trim();if(!name)throw new Error('品类名称无效');
   const ids=new Set(data.products.filter(p=>p.category===name).map(p=>p.id));
   if(data.quotes.some(q=>ids.has(q.product_id)))throw new Error('该品类已有报价，请先在报价审核处理，或改用「停用」');
   if(cloud)await request(`/rest/v1/products?category=eq.${encodeURIComponent(name)}`,{method:'DELETE'});
   else{const next=structuredClone(data);next.products=next.products.filter(p=>p.category!==name);persist(next);}
   const prefs=readPrefs();
   prefs.disabledCategories=prefs.disabledCategories.filter(c=>c!==name);
   if(!prefs.deletedCategories.includes(name))prefs.deletedCategories.push(name);
   writePrefs(prefs);
   return cloud?this.reload():viewData();
  },
  async restoreCategory(category){
   requireAdmin();const name=String(category||'').trim();if(!name)throw new Error('品类名称无效');
   const prefs=readPrefs();
   prefs.disabledCategories=prefs.disabledCategories.filter(c=>c!==name);
   prefs.deletedCategories=prefs.deletedCategories.filter(c=>c!==name);
   writePrefs(prefs);return viewData();
  },
  // 本机数据跨设备搬运：导出完整备份 → 在另一台设备导入（覆盖该设备数据）。
  // 云端模式下改为「合并导入」：本机已有数据搬进共享库，不覆盖云端已有记录。
  async importBackup(text){
   requireAdmin();
   let raw;try{raw=JSON.parse(String(text));}catch{throw new Error('备份文件不是有效的 JSON');}
   if(!raw||!Array.isArray(raw.products)||!Array.isArray(raw.quotes))throw new Error('备份内容缺少产品库或报价数据');
   if(cloud){
    const stat=await pushBackupToCloud(raw);
    const view=await this.reload();
    this.lastImportMessage=`已合并到共享数据库：产品 ${stat.products} 个、报价 ${stat.quotes} 条`+(stat.failed?`，失败 ${stat.failed} 条`:'');
    return view;
   }
   const clean={products:raw.products,quotes:raw.quotes,leads:Array.isArray(raw.leads)?raw.leads:[],deletionRequests:Array.isArray(raw.deletionRequests)?raw.deletionRequests:[],audit:Array.isArray(raw.audit)?raw.audit:[]};
   if(raw.prefs){const prefs=readPrefs();const names=v=>Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string'))]:null;
    prefs.disabledCategories=names(raw.prefs.disabledCategories)??prefs.disabledCategories;
    prefs.deletedCategories=names(raw.prefs.deletedCategories)??prefs.deletedCategories;
    writePrefs(prefs);}
   localStorage.setItem(DATA_KEY,JSON.stringify(clean));
   return this.init();
  },
  async members(){requireAdmin();return cloud?request('/rest/v1/members?select=*&order=created_at.asc'):structuredClone(demoMembers);},
  async accountAction(action,fields){if(!cloud)throw new Error('当前为本机演示，请先连接团队数据库后管理员工账号');if(action!=='change_password')requireAdmin();return request('/functions/v1/account-admin',{method:'POST',body:{...fields,action}});},
  backup(){return JSON.stringify({version:3,exported_at:new Date().toISOString(),...data,prefs:readPrefs()},null,2);},
};
function requireAdmin(){if(store.role!=='admin'||store.member?.active===false||store.requiresPasswordChange)throw new Error('需要有效管理员权限');}
function checkReason(reason){if(typeof reason!=='string'||reason.trim().length<4||reason.length>500)throw new Error('请填写 4–500 字原因');}
function localAudit(next,action,target_id,details={}){next.audit.push({id:crypto.randomUUID(),actor:store.member.id,action,target_id,details,created_at:new Date().toISOString()});}
function persist(next){try{localStorage.setItem(DATA_KEY,JSON.stringify(next));}catch{throw new Error('保存失败：浏览器空间不足，请导出备份');}data=next;}
async function mergeDiscovery(){
  data.leads||=[];
  try{const response=await fetch(new URL('../data/discovery.json',import.meta.url),{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error('无法读取采集快照');const snapshot=await response.json();if(!Array.isArray(snapshot.items))throw new Error('采集快照格式错误');const states=new Map(data.leads.map(l=>[l.id,l.status]));const incoming=snapshot.items.map(l=>({...l,...decodeRef(l.ref),status:states.get(l.id)||'pending'}));const ids=new Set(incoming.map(l=>l.id));data.leads=[...incoming,...data.leads.filter(l=>!ids.has(l.id)&&l.status!=='pending')];store.discovery={fetched_at:snapshot.fetched_at,runs:snapshot.runs};}catch(error){store.discovery={error:error.message};}
}
// 本机备份 → 共享数据库：产品按 id 或「品类+名称+状态+规格」对齐后合并，
// 报价按 id 去重插入；单条异常不影响整批，最后回报成功/失败数量。
async function pushBackupToCloud(raw){
 const productFields=['id','category','name','state','spec'];
 const quoteFields=['id','product_id','supplier','province','city','price','basis','source','source_name','source_url','quoted_on','valid_until','min_order','freight','notes','status'];
 const bases=new Set(['factory','delivered','untaxed']),sources=new Set(['manual','engine']),statuses=new Set(['pending','approved','rejected']);
 const pick=(row,keys)=>{const out={};for(const k of keys){const v=row[k];if(v!==undefined&&v!==null&&v!=='')out[k]=v;}return out;};
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const products=(raw.products||[]).map(p=>pick(p,productFields)).filter(p=>p.id&&p.category&&p.name&&p.state&&p.spec);
 const existing=await request('/rest/v1/products?select=id,category,name,state,spec');
 const byId=new Map(existing.map(p=>[p.id,p]));
 const byKey=new Map(existing.map(p=>[[p.category,p.name,p.state,p.spec].join('\u0001'),p]));
 const idMap=new Map(),toInsert=[];
 for(const p of products){
  if(byId.has(p.id)){idMap.set(p.id,p.id);continue;}
  const key=[p.category,p.name,p.state,p.spec].join('\u0001');
  if(byKey.has(key)){idMap.set(p.id,byKey.get(key).id);continue;}
  idMap.set(p.id,p.id);toInsert.push(p);byKey.set(key,p);byId.set(p.id,p);
 }
 if(toInsert.length)await request('/rest/v1/products',{method:'POST',body:toInsert,headers:{Prefer:'return=minimal'}});
 const quotes=(raw.quotes||[]).map(q=>pick(q,quoteFields)).filter(q=>{
  const productId=idMap.get(q.product_id);
  if(!q.id||!productId)return false;
  q.product_id=productId;
  if(!(Number(q.price)>0)||!q.quoted_on||q.quoted_on>today)return false;
  // 导入不再替缺失的有效期补当天，缺了就当这条数据不完整、跳过并计入失败。
  if(!q.valid_until)return false;
  if(q.valid_until<q.quoted_on)return false;
  if(!bases.has(q.basis))return false;
  q.source=sources.has(q.source)?q.source:'manual';
  if(statuses.has(q.status)===false)q.status='pending';
  return true;
 });
 let inserted=0,failed=0;
 for(let i=0;i<quotes.length;i+=150){
  const batch=quotes.slice(i,i+150);
  try{
   await request('/rest/v1/quotes?on_conflict=id',{method:'POST',body:batch,headers:{Prefer:'resolution=ignore-duplicates,return=minimal'}});
   inserted+=batch.length;
  }catch{
   for(const one of batch){
    try{await request('/rest/v1/quotes?on_conflict=id',{method:'POST',body:[one],headers:{Prefer:'resolution=ignore-duplicates,return=minimal'}});inserted++;}
    catch{failed++;}
   }
  }
 }
 return {products:products.length,quotes:inserted,failed};
}
// 分页读全量：每批 4 页并发，避免跨境链路逐页排队。
const READ_PAGE=1000, READ_BATCH=4, READ_BATCH_MAX=100;
async function readPages(table,{select='*',order='id',batch=READ_BATCH,page=READ_PAGE,maxPages=READ_BATCH_MAX}={}){
  const rows=[],pageUrl=offset=>`/rest/v1/${table}?select=${select}&order=${order}.asc,id.asc&limit=${page}&offset=${offset}`;
  for(let start=0;start<maxPages;start+=batch){
    const pages=await Promise.all(Array.from({length:batch},(_,i)=>request(pageUrl((start+i)*page))));
    for(const part of pages){rows.push(...part);if(part.length<page)return rows;}
  }
  throw new Error('数据量超出单次读取上限，请缩小时间范围后重试');
}
async function readAll(table,order){return readPages(table,{order});}
// 只取最近的 N 行：日志类表（审计）历史越长越拖慢每次读库，界面也只展示最近 100 条。
// 工厂资源只取页面要显示的列：整表 30 列里有一半（沟通记录、备注、评分）本页不用，
// 跨境链路上少传一半字段，登录后第一屏就快一截。
const FACTORY_COLUMNS='id,name,province,city,address,credit_code,contact_name,contact_phone,products,certifications,capacity,verify_status,data_origin,source_url,collected_at,last_checked_at,factory_kind';
// 迁移没跑时（factory_kind 列还不存在）退回这一组列：页面照常能开，只是包材分类为空。
const FACTORY_COLUMNS_LEGACY=FACTORY_COLUMNS.replace(',factory_kind','');
async function readFactories(){
 const read=columns=>readPages('factory_resources',{select:columns,order:'id'});
 try{return await read(FACTORY_COLUMNS);}
 catch(error){
  // 部署先于数据库迁移是常态：新列不存在时不要整页报错，退回旧列即可。
  if(!/factory_kind|42703|column .*does not exist/i.test(String(error&&error.message||'')))throw error;
  return read(FACTORY_COLUMNS_LEGACY);
 }
}
// 最近几批工厂采集：资源中心用来说明「自动采到底跑没跑、抓到多少」。
// 读不到不影响工厂列表，返回 null 由调用方保留旧值。
async function readFactoryBatches(){
 try{return await request('/rest/v1/collect_batches?select=batch_id,created_at,pulled_at,status,stats_json&order=id.desc&limit=5');}
 catch{return null;}
}
async function readRecent(table,order,limit){return request(`/rest/v1/${table}?select=*&order=${order}.desc&limit=${limit}`);}
// 改进建议的本机兜底：云端表未建、或网络不通时，先存在这台设备上，不丢记录。
const IMPROVE_KEY='hqt-improve-v1';
const IMPROVE_ARCHIVE_KEY='hqt-improve-archive-v1';
function readLocalImprovements(){try{const rows=JSON.parse(localStorage.getItem(IMPROVE_KEY)||'[]');return Array.isArray(rows)?rows.filter(row=>row&&row.status!=='archived'):[];}catch{return[];}}
function writeLocalImprovements(rows){try{localStorage.setItem(IMPROVE_KEY,JSON.stringify((rows||[]).slice(-200)));}catch{}}
// 已处理留底：2026-12-02 用户要求只留最近 20 条，新的进来覆盖最旧的，不再长期备份。
// 本机同样按 20 条截断；云端在归档后单独清理超出的部分。
function readLocalImproveArchive(){try{const rows=JSON.parse(localStorage.getItem(IMPROVE_ARCHIVE_KEY)||'[]');return Array.isArray(rows)?rows.filter(row=>row&&row.id):[];}catch{return[];}}
function writeLocalImproveArchive(rows){try{localStorage.setItem(IMPROVE_ARCHIVE_KEY,JSON.stringify((rows||[]).slice(0,IMPROVE_ARCHIVE_LIMIT)));}catch{}}
// 待处理 + 归档各取一批：归档只取最近 20 条，和「不断覆盖」的口径一致。
// 表还没建时 PostgREST 会报 404，这里吞掉异常并标记本机模式，避免一条新功能把整页加载拖死。
async function loadImprovements(){
  let open=[],archived=[];
  try{
    [open,archived]=await Promise.all([
      request('/rest/v1/improvements?select=*&status=eq.open&order=created_at.asc&limit=200'),
      request(`/rest/v1/improvements?select=*&status=eq.archived&order=archived_at.desc&limit=${IMPROVE_ARCHIVE_LIMIT}`)
    ]);
    store.improveOffline=false;
  }catch{store.improveOffline=true;open=[];archived=[];}
  const local=readLocalImprovements().filter(row=>!open.some(cloud=>cloud.id===row.id));
  open=[...open,...local].sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
  // 本机归档与云端归档合并去重：云端读不到时，至少本机处理过的记录还能查。
  const known=new Set(archived.map(row=>row.id));
  const localArchived=readLocalImproveArchive().filter(row=>!known.has(row.id));
  archived=[...archived,...localArchived].sort((a,b)=>String(b.archived_at||b.created_at||'').localeCompare(String(a.archived_at||a.created_at||''))).slice(0,IMPROVE_ARCHIVE_LIMIT);
  // 云端能读时顺手把缺的本机副本补齐，之后断网也查得到（只补不覆盖）。
  if(archived.length&&!store.improveOffline){
    const saved=new Set(readLocalImproveArchive().map(row=>row.id));
    const missing=archived.filter(row=>!saved.has(row.id));
    if(missing.length)writeLocalImproveArchive([...missing,...readLocalImproveArchive()]);
  }
  return {open,archived};
}
async function request(path,{method='GET',body,headers={},anonymous=false}={}){
  if(!anonymous&&session?.refresh_token&&session.expires_at<Date.now()/1000+60){if(!refreshTask)refreshTask=request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token},anonymous:true}).then(value=>{session={...value,expires_at:Math.floor(Date.now()/1000)+value.expires_in};localStorage.setItem(SESSION_KEY,JSON.stringify(session));}).finally(()=>{refreshTask=null;});await refreshTask;}
  let response;
  try{
    // 20 秒对手机移动网络偏紧：跨境首包有时就要十几秒，超时会被误判成「登录失败」。
    response=await fetch(config.supabaseUrl.replace(/\/$/,'')+path,{method,headers:{apikey:config.supabaseKey,Authorization:`Bearer ${!anonymous&&session?.access_token?session.access_token:config.supabaseKey}`,'Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(45000)});
  }catch(error){
    // 网络层失败与口令错误必须分开报：过去都落成一句英文 abort，用户无从判断该改密码还是换网络。
    const timeout=error?.name==='AbortError'||error?.name==='TimeoutError';
    throw new Error(timeout?'连接数据库超时（45 秒）。国内网络访问云端数据库时常不稳定，请切换 Wi-Fi / 移动网络后重试':'连不上云端数据库，请检查手机网络后重试');
  }
  const raw=await response.text();let value;try{value=raw?JSON.parse(raw):null;}catch{throw new Error('服务器返回了无法识别的数据');}if(!response.ok)throw new Error(value?.error||value?.msg||value?.message||value?.error_description||'操作未获授权或连接失败');return value;
}

// 登录页用：单独探一次数据库是否可达，避免「到底是密码错还是网断了」分不清。
// 返回 ok / fail，任何异常都吞掉，只用于提示，不影响正常流程。
export async function probeCloud(){
  try{
    const response=await fetch(config.supabaseUrl.replace(/\/$/,'')+'/auth/v1/health',{headers:{apikey:config.supabaseKey},signal:AbortSignal.timeout(10000)});
    // 401 / 404 说明域名和 TLS 都通了，只是没带凭证，同样算「能连上」。
    return response.status<500?'ok':'fail';
  }catch{return 'fail';}
}

function viewData(){
 const base=cloud||store.role==='admin'?data:{...data,quotes:data.quotes.filter(q=>!q.deleted_at&&(q.status==='approved'||q.created_by===store.member.id||can(store.member,'can_review_quotes'))),deletionRequests:data.deletionRequests.filter(r=>r.requested_by===store.member.id),audit:[],members:[store.member]};
 // 价格口径自检：历史里「元/斤当元/kg」「元/kg当元/斤」的误录，在读取时按倍数还原。
 // 只改交给页面的副本，data.quotes 与云端一个字节都不动；原值留在 priceFix 里可回查。
 const units=withUnitAudit(base.quotes,base.products||[]);
 return {
  ...base,quotes:units.quotes,unitAudit:units.audit,prefs:readPrefs(),
  leadsLoaded,factoriesLoaded,leadsLoading:Boolean(leadsLoadTask),factoriesLoading:Boolean(factoryLoadTask),
  leadsError,factoryError,
 };
}

// 几千条报价逐条做一次判定约几毫秒，但页面每次重绘都会取一次数据，没必要重算。
// 以数组引用为键缓存；豁免名单变化时由 refreshUnits() 主动失效。
let unitCache=null;
function withUnitAudit(quotes,products){
 if(unitCache&&unitCache.quotes===quotes&&unitCache.products===products)return unitCache.value;
 const audit=auditUnitMixups(quotes,products);
 const value={quotes:applyUnitMixups(quotes,audit),audit};
 unitCache={quotes,products,value};
 return value;
}
