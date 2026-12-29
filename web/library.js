import {L,T,locale,translate,post} from './ui.js';
const listeners=new Set();
import { gallery,visibleCategories,categoryName,chosen } from './picker.js';
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

import {attachCrop,readFrame,cropStyles,cropInProgress} from "./crop.js";
let activeNode,hoverNode;
const url=(r,thumb=false)=>api.apiURL('/lil/pic/'+r.id+'?v='+r.v+(thumb?'&thumb=1':''));
const option=(label,value)=>new Option(label,value);
const $=(root)=>s=>root.querySelector(s);
const css=name=>new URL(name,import.meta.url).href;
const id=()=>Math.random().toString(36).slice(2)+Date.now();
let data={rows:[],cats:[],errors:[]},byId=new Map(),stars=new Set(),pending;
// A ComfyUI process started before an upgrade can still serve the v6 catalog.
// Match library.py's key(normcase(path)) so the selection survives a restart.
async function ensureSources(d){
 const dirs=d.options.roots;
 const sources=d.sources??={};
 const ids=dirs.map(r=>sources[r.path]?.id);
 const valid=new Set(ids.filter(Boolean));
 if(valid.size===dirs.length&&dirs.every(r=>Array.isArray(sources[r.path].labels))&&
    d.rows.every(row=>valid.has(row.source)))return;
 const normalize=p=>/^[A-Za-z]:[\\/]/.test(p)?p.replaceAll('/','\\').toLowerCase():p;
 const categories=new Map(d.cats.map(cat=>[cat.toLowerCase(),cat]));
 const roots=await Promise.all(dirs.map(async (dir,i)=>{
   const path=normalize(dir.path),src=sources[dir.path]??={};
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(path));
   src.id=Array.from(new Uint8Array(hash,0,16),x=>x.toString(16).padStart(2,'0')).join('');
   const labels=new Set(),disabled=new Set([...(d.options.disabled||[]),...(dir.hidden||[])]);
   if(dir.enabled)for(const name of src.categories||[]){
     if(disabled.has(name))continue;
     const label=d.options.merge===false?name+' · '+path.split(/[\\/]/).pop()+' ['+(i+1)+']':name;
     const cat=categories.get(label.toLowerCase());
     if(cat)labels.add(cat)
   }
   return {src,labels,prefix:path+(path.includes('\\')?'\\':'/')}
 }));
 roots.sort((a,b)=>b.prefix.length-a.prefix.length);
 for(const row of d.rows){
   const path=normalize(row.path);
   const root=roots.find(r=>path.startsWith(r.prefix));
   if(root){row.source=root.src.id;root.labels.add(row.cat)}
 }
 for(const {src,labels} of roots)src.labels=[...labels]
}
async function read(force=false,fresh=false){
 if(!pending||force||fresh){
   const job=api.fetchApi('/lil/list?refresh='+(force?1:0)).then(async res=>{
    const d=await res.json().catch(()=>({}));
    if(!res.ok)throw Error(d.error||T("读取失败，请检查本地图库目录和 ComfyUI 日志"));
    await ensureSources(d);
    if(job===pending){data=d;byId=new Map(d.rows.map(r=>[r.id,r]));stars=new Set(d.favorites);locale(d.options.lang);for(const fn of listeners)fn()}
   });
   pending=job;
 }
 try{await pending}catch(e){pending=null;throw e}
}
async function action(action,id,on){
 const res=await api.fetchApi('/lil/action',{method:'POST',headers:{'Content-Type':'application/json','X-LIL':'1'},body:JSON.stringify({action,id,on})});
 if(!res.ok)throw Error(T("操作失败，请刷新图库"));
 if(action==='favorite') stars=new Set(await res.json());
}
function filtered(s){
 const q=s.q.trim().normalize().toLowerCase();
 const omitted=new Set(s.omit);
 const cats=new Set(chosen(s));
 const list=data.rows.filter(r=>!omitted.has(r.source)&&(!cats.size||cats.has(r.cat))&&(!s.fav||stars.has(r.id))&&(!s.sub||r.sub.split('/')[0]===s.sub)&&(!q||(r.name+' '+r.sub+' '+r.cat).normalize().toLowerCase().includes(q)));
 // Backend returns a natural filename rank so sequence order matches this view.
 list.sort((a,b)=>a.rank-b.rank);
 if(s.sort==='desc')list.reverse();
 if(['mtime','ctime','size','area'].includes(s.sort))list.sort((a,b)=>s.sort==='area'?b.w*b.h-a.w*a.h:b[s.sort]-a[s.sort]);
 return list;
}
function makeNode(node){
 const widget=node.widgets.find(w=>w.name==='selection');
 if(!widget)return;
 let state,shown,notice,disposed=false,defaultsPending=false;
 let queue=Promise.resolve();
 function enqueue(task){
   const work=queue.then(task);
   queue=work.catch(e=>{q('small').textContent=e.message});
   return work
 }
 function nav(move,index,s=state,display=shown){
   const {instance,cat,cats,sub,q:query,fav,omit}=s;
   return post('navigation',{move,index,state:{instance,cat,cats,sub,q:query,fav,omit},uid:String(node.id),shown:display})
 }
 function remember(){
   const s=state,i=shown;
   if(i&&byId.has(i))enqueue(()=>nav('visit',null,s,i))
 }

 const host=document.createElement('div'),root=host.attachShadow({mode:'open'}),q=$(root);
 host.style.cssText='height:100%;width:100%;min-height:0;pointer-events:auto';
 root.innerHTML=`<style>
 *{box-sizing:border-box}section{font:13px "Microsoft YaHei UI",sans-serif;color:#ddd;display:flex;flex-direction:column;height:100%;gap:6px;padding:3px 6px}
 label,button{display:flex;align-items:center;justify-content:space-between;border-radius:7px;padding:5px 10px;background:#333438;color:#bbb;border:0;font:inherit;min-height:28px}
 button,select{cursor:pointer}select,span{color:#eee;text-align:right;max-width:76%;background:#333438;font:inherit;border:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 #filename{width:76%;min-width:0;text-align:right;color:#eee;font:inherit;border:0;outline:0;padding:0;background:transparent;cursor:text;user-select:text;-webkit-user-select:text;text-overflow:ellipsis}
 #filename:focus{text-overflow:clip}#filename::selection{color:white;background:#456ba1}
 #browse{background:#e6efe9;color:#274b40;justify-content:center;min-height:34px;font-weight:600}button:hover{filter:brightness(1.12)}
 article{position:relative;flex:1;min-height:110px;overflow:hidden;display:flex;align-items:center;justify-content:center;text-align:center}
 img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;cursor:default}
 nav{display:none;position:absolute;top:45%;left:0;right:0;justify-content:space-between;pointer-events:none}
 article:hover nav{display:flex}nav button{pointer-events:auto;font-size:20px;background:#222b;color:white}
 small{display:block;text-align:center;color:#aaa;min-height:17px}p{white-space:pre-line;line-height:1.9;color:#aaa}
 #star{position:absolute;top:6px;right:5px;font-size:18px;background:#222a;color:#fff}
 #types{background:#252528;border:1px solid #555;border-radius:8px;padding:7px;box-shadow:0 10px 30px #0005;position:fixed;margin:0;max-height:40vh}
 #typeName{max-width:76%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 #types input{box-sizing:border-box;width:100%;background:#19191b;border:1px solid #666;border-radius:6px;color:white;padding:8px;margin-bottom:5px}
 #types button{width:100%;background:none;color:white;text-align:left}#types button:hover,#types .active{background:#49494d}
${cropStyles}
 .editing-frame nav,.editing-frame #star{display:none!important}
 .editing-frame img{cursor:crosshair}
 section{position:relative}
 section:has(>.frame-tools) :is(#typesBtn,.toggles){visibility:hidden}
 .frame-tools{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));grid-template-rows:repeat(2,1fr);gap:4px;
   inset:auto 0 4px;width:auto;height:52px;max-height:none;overflow:visible}
 section>.frame-tools{inset:3px 6px auto;height:66px}
 .frame-tools button{padding:0;min-width:0;background:#333438;white-space:nowrap}
 .frame-tools .ratio-custom{grid-column:span 2;font-size:12px}
 .frame-tools .frame-reset{margin:0;border:0}
 .frame-tools button:hover{background:#44464b;text-decoration:none}
 .frame-tools button[aria-pressed=true]{background:#2b483d}
 .toggles{display:flex;background:#333438;border-radius:7px;padding:3px;gap:4px}
 .toggles button{flex:1;justify-content:center;gap:10px;min-height:26px}
 .toggles button:after{content:"";width:25px;height:14px;border-radius:10px;background:radial-gradient(circle at 7px,#25252a 5px,transparent 6px),#505057}
 .toggles button[aria-pressed=true]{color:#b6e2c8;background:#2b3d36}
 .toggles button[aria-pressed=true]:after{background:radial-gradient(circle at 18px,white 5px,transparent 6px),#658e77}
 [hidden]{display:none!important}
 </style><section><button id="typesBtn">类型<span id="typeName">全部 ▾</span></button><div id="types" popover><input placeholder="搜索类型" type="search"><div></div></div><div class="toggles"><button id="seq" title="每次点击运行从当前图开始，同一批从第二张起按顺序换图">顺序</button><button id="rand" title="每次点击运行从当前图开始，同一批从第二张起随机换图，停在最后使用的图片">随机</button></div>
 <label>图像<input id="filename" readonly spellcheck="false" aria-label="图片文件名"></label><button id="browse">浏览本地图库</button>
 <article><p>正在读取图库…</p><img hidden draggable="false"><nav><button id="left">‹</button><button id="right">›</button></nav><button id="star" hidden>♡</button></article><small></small></section>`;
 node.addDOMWidget('lil_browser','lil_browser',host,{serialize:false,hideOnZoom:false,margin:12,getMinHeight:()=>405,getMaxHeight:()=>undefined});
 node.setSize([Math.max(340,node.size[0]),Math.max(595,node.size[1])]);
 const box=q('article'),section=q('section');
 let preview=q('img'),sourceKey='',ticket=0;
 const dims=(w,h)=>q('small').textContent=w+' × '+h;
 function layout(){
   const w=box.clientWidth,h=box.clientHeight,editing=editor.editing;
   const iw=preview.naturalWidth,ih=preview.naturalHeight;
   const [left,top,right,bottom]=readFrame(editing?null:state?.crops?.[shown],iw,ih);
   const cw=right-left,ch=bottom-top;
   // Keep the original image fitted and centered across preview, edit and cancel.
   // A saved selection changes only the clipping mask, never the image transform.
   const scale=Math.min(w/Math.max(1,iw),h/Math.max(1,ih));
   Object.assign(preview.style,{
     width:iw*scale+'px',height:ih*scale+'px',
     left:(w-iw*scale)/2+'px',top:(h-ih*scale)/2+'px',
     clipPath:editing||!iw||!ih||cw===iw&&ch===ih?'':'inset('+[top/ih,1-right/iw,1-bottom/ih,left/iw].map(n=>n*100+'%').join(' ')+')'
   });
   if(iw)dims(cw,ch);
   editor.position();
 }
 function replacePreview(im){
   if(im!==preview){preview.replaceWith(im);preview=im}
   im.hidden=false;im.draggable=false;
 }
 function changed(){
   widget.value=JSON.stringify(state);node.graph?.change?.();node.setDirtyCanvas(true,true);
 }
 function selectCurrent(){state.ids=[shown];state.reset=id()}
 const editor=attachCrop({
   root:section,box,state:()=>state,selected:()=>shown,layout,setDimensions:dims,
   commit:()=>{selectCurrent();changed()}
 });
 const observer=new ResizeObserver(layout);observer.observe(box);
 translate(root);
 const prepare=()=>{
   editor.confirmForQueue();
   // ComfyUI emits this once per submission, before serializing the individual prompts.
   if(state?.mode===2||state?.mode===3){
     state.reset=id();
     widget.value=JSON.stringify(state);
   }
 };
 api.addEventListener('promptQueueing',prepare);
 const display=async r=>{
   const key=r?url(r):'';
   if(key===sourceKey){if(!editor.editing)layout();return}
   sourceKey=key;
   const rev=++ticket;
   editor.setSource(null);preview.hidden=true;q('small').textContent='';
   if(!r)return;
   const im=new Image();im.src=key;im.draggable=false;
   try{
     await im.decode();if(rev!==ticket||disposed)return;
     replacePreview(im);layout();await editor.setSource(im);
   }catch(e){if(rev===ticket){sourceKey='';q('p').textContent=T('无法预览，请刷新图库')}}
 };
 function update(){
   if(disposed)return;
   if(!state||!data.options)return;
   translate(root);
   if(defaultsPending){
     const {cols,flow,sort}=data.options;
     Object.assign(state,{cols,flow,sort});widget.value=JSON.stringify(state);defaultsPending=false;
   }
   const r=byId.get(shown);
   const selected=chosen(state);
   const caption=selected.map(c=>categoryName(c,data,state.omit)).join('、');
   const title=state.fav?T('收藏'):selected.length>1?L('已选 '+selected.length+' 个分类',selected.length+' categories'):caption||T('全部');
   q('#typeName').textContent=title+(selected.some(c=>!data.cats.includes(c))?L('（离线）',' (offline)'):'')+' ▾';
   q('#typeName').title=caption||title;
   q('#seq').setAttribute('aria-pressed',state.mode===3);q('#rand').setAttribute('aria-pressed',state.mode===2);
   q('#filename').value=r?.name||'';
   q('#filename').placeholder=T('未选择');
   q('#filename').title=r?.path||'';
   q('#browse').textContent=data.configured?T('浏览本地图库'):L('＋ 添加图片目录','＋ Add image folder');
   q('p').textContent=r?'':!data.configured?L('选择根目录，子文件夹将自动成为分类','Choose a folder to turn its subfolders into categories'):shown?L('图片不可用，请刷新或重新选择','Image unavailable. Refresh or reselect.'):L('点击「浏览本地图库」选择图片','Browse your library to select an image');
   q('#star').hidden=!r;
   q('#star').textContent=stars.has(shown)?'♥':'♡';
   display(r);
 }
 // Crop belongs to the current selection, including when opening older workflows.
 function keepCurrentCrop(s,current){
   const rect=s.crops?.[current],ratio=s.ratios?.[current];
   s.crops=current&&rect?{[current]:rect}:{};
   s.ratios=current&&rect&&ratio?{[current]:ratio}:{};
 }
 function save(s,display=s.ids[0]){
   keepCurrentCrop(s,display);
   if(display===shown && s.crops?.[display]!==state.crops?.[display])sourceKey=null;
   state=s;shown=display;changed();update();
 }
 function restore(){
   let saved={};try{saved=JSON.parse(widget.value||'{}')}catch{}
   defaultsPending=!saved.instance;
   state={cat:'',mode:0,q:'',sub:'',sort:'name',fav:false,cols:6,flow:false,crops:{},ratios:{},ids:[],instance:id(),...saved};
   if(![2,3].includes(state.mode))state.mode=0;
   // Reopening a saved workflow starts with its own preview, even in the same server session.
   if(state.mode===2)state.reset=id();
   delete state.pin;
   state.ids=state.ids.slice(0,1);sourceKey=null;
   shown=state.ids[0];keepCurrentCrop(state,shown);widget.value=JSON.stringify(state);
   read().then(update).catch(e=>q('p').textContent=e.message);
 }
 function step(dir){
   if(editor.editing)editor.cancel();
   if(!dir||state.mode===2){
     return enqueue(async()=>{
       const origin=state;
       const item=await nav(!dir?'random':dir<0?'back':'forward');
       if(state!==origin||disposed)return;
       if(item.boundary){q('small').textContent=L('已到最早一张','At oldest image');return}
       if(item.id)save({...state,ids:[item.id],reset:id()});
     })
   }
   const list=filtered(state);if(!list.length)return;
   const pos=list.findIndex(r=>r.id===shown);
   const r=list[pos<0?0:(pos+dir+list.length)%list.length];
   save({...state,ids:[r.id],reset:id()});remember()
 }
 q('#left').onclick=()=>step(-1);q('#right').onclick=()=>step(1);
 function selectType(cat,fav=false){
   q('#types').hidePopover();
   const next={...state,cat,cats:[],sub:'',q:'',fav,reset:id()};
   forgetFilter();
   const r=filtered(next)[0];save({...next,ids:r?[r.id]:[]});
   const initial=state;
   if(r&&state.mode===2)enqueue(async()=>{
     const item=await nav('resume',null,initial,r.id);
     if(state===initial&&item.id)save({...initial,ids:[item.id]})
   });
   else remember();
 }
 function renderTypes(){
   const box=q('#types div'),v=q('#types input').value.normalize().toLowerCase();
   box.replaceChildren();
   for(const cat of ['',...visibleCategories(data,state.omit),null]){
     const text=cat===null?T('收藏'):cat?categoryName(cat,data,state.omit):T('全部');if(!text.normalize().toLowerCase().includes(v))continue;
     const btn=document.createElement('button');btn.textContent=text;
     if(state.fav?cat===null:cat?chosen(state).includes(cat):cat===''&&!chosen(state).length){btn.className='active';btn.append('　✓')}
     btn.onclick=()=>selectType(cat||'',cat===null);box.append(btn)
   }
 }
 q('#types input').oninput=renderTypes;
 q('#types input').onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')q('#types button')?.click()};
 q('#typesBtn').onclick=()=>{
   const b=q('#typesBtn').getBoundingClientRect(),box=q('#types');
   box.style.width=Math.max(210,b.width)+'px';box.style.left=Math.max(0,Math.min(innerWidth-Math.max(210,b.width),b.left))+'px';
   box.style.top=Math.max(0,Math.min(innerHeight*.59,b.bottom+2))+'px';
   q('#types input').value='';renderTypes();box.showPopover();q('#types input').focus()
 };
 for(const [selector,mode] of [['#seq',3],['#rand',2]]){
   q(selector).onclick=()=>{editor.confirmForQueue();save({...state,mode:state.mode===mode?0:mode,ids:shown?[shown]:[],reset:id()})};
 }
 async function star(){
   if(!byId.has(shown))return;
   try{await action('favorite',shown,!stars.has(shown));update();q('small').textContent=stars.has(shown)?T('♥ 已收藏'):T('已取消收藏');
   clearTimeout(notice);notice=setTimeout(update,1500)}catch(e){q('small').textContent=e.message}
 }
 q('#star').onclick=star;
 const filename=q('#filename');
 filename.onclick=()=>{if(filename.selectionStart===filename.selectionEnd)filename.select()};
 for(const ev of ['keydown','keyup','copy','contextmenu'])filename.addEventListener(ev,e=>e.stopPropagation());
 host.onpointerenter=()=>hoverNode=node;
 host.onpointerleave=()=>{if(hoverNode===node)hoverNode=null};
 host.addEventListener('pointerdown',()=>activeNode=node,true);
 function shortcut(event){
   if(event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return;
   if(document.querySelector('dialog[open],.lil-dialog'))return;
   if(event.composedPath()[0]?.closest?.('textarea,input,select,[contenteditable=true],[role=textbox]'))return;
   if(!editor.editing&&cropInProgress())return;
   if(editor.key(event))return;
   if(!data.options?.keys)return;
   if(!editor.editing){
     const nodes=Object.values(app.canvas.selected_nodes??{});
     const owner=hoverNode??(nodes.includes(activeNode)?activeNode:nodes.length===1?nodes[0]:null);
     if(owner!==node)return
   }
   const key=event.key.normalize('NFKC').toLowerCase();
   const vertical=delta=>{
     const options=['',...visibleCategories(data,state.omit),null];
     const index=options.indexOf(state.fav?null:state.cat);
     const choice=options[(index+delta+options.length)%options.length];
     selectType(choice??'',choice===null)
   };
   const actions={
     x:()=>{if(shown)editor.clear()},
     s:()=>{if(!stars.has(shown))star()},
     h:()=>openGallery('recent'),r:()=>step(0),
     arrowleft:()=>step(-1),arrowright:()=>step(1),
     arrowup:()=>vertical(-1),arrowdown:()=>vertical(1)
   };
   if(!Object.hasOwn(actions,key)||editor.editing&&key!=='x')return;
   const arrow=key.startsWith('arrow');
   if(arrow&&event.shiftKey)return;
   event.preventDefault();event.stopImmediatePropagation();
   if(arrow||!event.repeat)actions[key]()
 }
 window.addEventListener('keydown',shortcut,true);
 for(const ev of ['pointerdown','mousedown','dblclick'])root.addEventListener(ev,e=>e.stopPropagation());
 const filterKey=()=>'LocalImageLibrary.filters.'+state.instance+'.'+node.id;
 function forgetFilter(){try{localStorage.removeItem(filterKey())}catch{}}
 function openGallery(panel){
   if(editor.editing)editor.cancel();
   if(document.querySelector('.lil-dialog'))return;
   gallery(structuredClone(state),(s,record=true)=>{save(s);if(record)remember()},update,{
     read,get:()=>({data,byId,stars}),action,filtered,option,id,url,nav:(move,index,scope)=>enqueue(()=>nav(move,index,scope)),
     filterKey:filterKey(),panel:panel||(!data.configured?'add':''),current:()=>shown,
     useRecent:i=>{
       const r=byId.get(i);if(!r)return;
       forgetFilter();
       save({...state,cat:r.cat,cats:[],sub:'',fav:false,q:'',omit:(state.omit||[]).filter(x=>x!==r.source),ids:[i],reset:id()});
       remember()
     },
     preference:(opts)=>{
       Object.assign(state,opts);
       changed();update()
     }
   })
 }
 q('#browse').onclick=()=>openGallery();
 listeners.add(update);
 const original=node.onConfigure;node.onConfigure=function(...args){original?.apply(this,args);restore()};
 const done=node.onExecuted;
 node.onExecuted=function(m){
   done?.call(this,m);
   if(disposed||!m?.lil_ids?.length)return;
   // A delayed result must not replace a newer manual selection.
   if(m.lil_reset&&(m.lil_reset[0]??null)!==(state.reset??null))return;
   shown=m.lil_ids[0];keepCurrentCrop(state,shown);
   state.ids=[shown];widget.value=JSON.stringify(state);update()
 };
 const remove=node.onRemoved;node.onRemoved=function(...a){disposed=true;listeners.delete(update);editor.dispose();observer.disconnect();api.removeEventListener("promptQueueing",prepare);if(activeNode===node)activeNode=null;if(hoverNode===node)hoverNode=null;clearTimeout(notice);window.removeEventListener('keydown',shortcut,true);remove?.apply(this,a)};
 restore();
}
app.registerExtension({name:'LocalImageLibrary.UI',beforeRegisterNodeDef(type,def){
 if(def.name!=='LocalImageLibrary')return;
 const create=type.prototype.onNodeCreated;
 type.prototype.onNodeCreated=function(...args){const result=create?.apply(this,args);makeNode(this);return result};
}});


