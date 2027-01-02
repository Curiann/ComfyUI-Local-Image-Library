import {T,L,isMac,keyHints,translate,progress,post} from './ui.js';
import {mountMenus} from './menus.js';
import {createViewport} from './viewport.js';
import {editColor} from './colors.js';
import {attachCrop,cropStyles} from './crop.js';
export function visibleCategories(data,omit){
 if(!omit?.length)return data.cats;
 const visible=new Set(Object.values(data.sources).filter(src=>!omit.includes(src.id)).flatMap(src=>src.labels));
 return data.cats.filter(cat=>visible.has(cat))
}
export const chosen=s=>s.cats?.length?s.cats:(s.cat?[s.cat]:[]);
// Keep workflow keys independent of localized Windows display names.
function parts(cat,data){
 const m=data.options.merge===false&&/^(.*) · (.*) \[(\d+)\]$/.exec(cat);
 return m?{base:m[1],folder:m[2],number:m[3]}:{base:cat}
}
const windowsPictures=new Map([['Camera Roll','本机照片'],['Saved Pictures','保存的图片'],['Screenshots','屏幕截图']]);
const pathNumbers=new WeakMap();
function numbers(data){
 if(!pathNumbers.has(data)){
   const index=new Map();
   data.options.roots.forEach((r,i)=>{
     const src=data.sources[r.path];if(!r.enabled||!src)return;
     for(const c of src.labels){
       if(!index.has(c))index.set(c,[]);
       index.get(c).push({id:src.id,n:i+1})
     }
   });
   pathNumbers.set(data,index)
 }
 return pathNumbers.get(data)
}
export function categoryName(cat,data,omit=[]){
 const {base,folder,number}=parts(cat,data);
 const pictures=folder?.toLowerCase()==='pictures'&&/^[A-Za-z]:[\\/]/.test(data.options.roots[number-1]?.path||'');
 const name=base==='未分类'?T(base):pictures?L(windowsPictures.get(base)||base,base):base;
 if(data.options.showPathNumbers===false)return name;
 const suffix=number?' ['+number+']':(numbers(data).get(cat)||[]).filter(r=>!omit.includes(r.id)).map(r=>' ['+r.n+']').join('');
 return name+suffix
}
function categoryRefs(data,selected){
 const refs=[];
 for(const src of Object.values(data.sources)){
   for(const c of src.labels)if(selected.includes(c))refs.push([src.id,parts(c,data).base.toLowerCase()])
 }
 return refs
}
function restoreCategories(data,refs){
 const found=new Set();
 for(const src of Object.values(data.sources)){
   const names=new Set(refs.filter(ref=>ref?.[0]===src.id).map(ref=>ref[1]));
   for(const c of src.labels)if(names.has(parts(c,data).base.toLowerCase()))found.add(c)
 }
 return data.cats.filter(c=>found.has(c))
}
const viewKey='LocalImageLibrary.view.v7';
let view={};
function readView(){
 try{view=JSON.parse(localStorage.getItem(viewKey))||{}}catch{}
 view.omit=Array.isArray(view.omit)?view.omit.filter(x=>typeof x==='string'&&x):[];
 return view
}
export function gallery(s,save,update,tools){
 const {read,get,action,filtered,option,id,url}=tools;
 const prefs=readView();
 const colors={...prefs.colors};
 let anchor=null,remembered;
 try{remembered=JSON.parse(localStorage.getItem(tools.filterKey))}catch{}
 if(!Array.isArray(remembered?.refs))remembered=null;
 if(remembered){
   if(remembered.fav!==s.fav||remembered.sub!==s.sub||JSON.stringify(remembered.selected)!==JSON.stringify(chosen(s))){
     s.q='';s.scroll=0
   }
   s.fav=!!remembered.fav;s.sub=remembered.sub||''
 }
 function storeFilter(){
   remembered={refs:categoryRefs(get().data,chosen(s)),selected:chosen(s),fav:s.fav,sub:s.sub};
   try{localStorage.setItem(tools.filterKey,JSON.stringify(remembered))}catch{notice(L('无法保存分类','Cannot save categories'))}
 }
 if(typeof prefs.flow==='boolean')s.flow=prefs.flow;
 if(Number.isInteger(prefs.cols))s.cols=prefs.cols;
 s.omit=[...prefs.omit];
 const host=document.createElement('div');host.className='lil-dialog';document.body.append(host);
 const root=host.attachShadow({mode:'open'}),q=sel=>root.querySelector(sel);
 root.innerHTML=`<style>${cropStyles}</style><link rel="stylesheet" href="${new URL('./base.css',import.meta.url)}">
 <link rel="stylesheet" href="${new URL('./gallery.css',import.meta.url)}">
 <link rel="stylesheet" href="${new URL('./menus.css',import.meta.url)}"> <dialog class="library" autofocus>
 <div class="pinned">
 <header><strong>Local Image Library</strong><nav id="menubar"></nav><span id="status"></span></header>
 <div class="toolbar">
 <select id="subcategory" aria-label="子目录"></select>
 <label class="search"><span>搜索</span><input placeholder="文件或目录" title="搜索文件名、类型或子目录" aria-label="搜索文件名、类型或子目录" type="search"><kbd>/</kbd></label>
 <select id="sort" aria-label="图片排序"><option value="shuffled" hidden disabled>随机排序</option><option value="name">文件名 ↑</option><option value="desc">文件名 ↓</option><option value="mtime">最近修改</option><option value="ctime">最近创建</option><option value="size">文件大小</option><option value="area">分辨率</option></select>
 <button id="dice" title="将当前筛选结果重新打乱">⚄　随机排序</button>
 <div class="paths"><button id="paths" aria-expanded="false" aria-controls="pathList"></button><div class="popup" id="pathList" hidden></div></div>
 <div class="settings"><label>大小<input type="range" min="5" max="20" dir="rtl"></label><button id="layout">瀑布流</button><button id="night"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 13.1A9.2 9.2 0 1 1 10.9 3a7.25 7.25 0 0 0 10.1 10.1Z"/><g><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></g></svg></button></div>
 <div class="actions"><button id="refresh">刷新</button><button id="close">关闭</button></div></div>
 <div class="tab-row">
 <button id="expand" aria-keyshortcuts="Tab" aria-controls="overflow" aria-expanded="false" disabled><svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
 <div class="categories"></div></div>
 <div class="categories" id="overflow" aria-label="更多分类" hidden></div>
 </div>
 <div id="msg">正在扫描图片目录…</div>
 <div class="grid"></div><div id="toast" hidden></div>
 </dialog>
 <dialog id="panel"></dialog><dialog id="pop"></dialog>
 <dialog class="viewer"><div class="split"><div class="stage"><img draggable="false"><button id="prev">‹</button><button id="next">›</button></div>
 <aside><div class="row"><small id="num"></small><button id="back" style="width:auto;margin-left:auto">返回图库　×</button></div><b></b><span id="spec"></span>
 <div class="crop-actions"><button id="applyCrop" class="primary"></button><button id="cancelCrop"></button></div>
 <button id="use" class="primary">使用此图片 → ComfyUI</button><button id="star"></button><button id="reveal">打开文件所在位置</button>
 <small id="tips"></small><small id="path"></small></aside></div></dialog>`;
 const dlg=q('.library'),viewer=q('.viewer'),grid=q('.grid'),pop=q('#pop');
 let img=q('.stage img');
 let list=[],current,drag=null,scale=1,dx=0,dy=0,timer,debounce;
 const el=(tag,text,cls='')=>{const e=document.createElement(tag);e.textContent=text;e.className=cls;return e};
 const button=(label,fn,cls='')=>{const b=el('button',label,cls);b.onclick=e=>{e.stopPropagation();fn(e)};return b};
 const click=(sel,fn)=>q(sel).onclick=fn;
 const toast=q('#toast');
 const notice=t=>{
   (viewer.open?viewer:dlg).append(toast);
   toast.textContent=t;toast.hidden=false;clearTimeout(timer);timer=setTimeout(()=>toast.hidden=true,1850)
 };
 function storeView(){
   view={night:view.night,tabOrder:view.tabOrder,cols:s.cols,omit:s.omit,colors,flow:s.flow};
   try{localStorage.setItem(viewKey,JSON.stringify(view))}catch{notice(L('无法保存浏览偏好','Cannot save browser preferences'))}
 }
 function paintNight(){
   const night=view.night===true,b=q('#night');
   host.classList.toggle('night',night);
   b.setAttribute('aria-pressed',String(night));
   const label=night?L('切换到日间模式','Switch to light mode'):L('切换到夜间模式','Switch to dark mode');
   b.setAttribute('aria-label',label)
 }
 click('#night',()=>{view.night=!view.night;paintNight();storeView()});
 const pathBtn=q('#paths'),pathList=q('#pathList');
 let palette=null,previewColor=null;
 function showPaths(open){
   pathBtn.setAttribute('aria-expanded',String(open));pathList.hidden=!open;
   if(open){
     pathList.style.left='0px';
     const right=pathList.getBoundingClientRect().right;
     pathList.style.left=Math.min(0,innerWidth-36-right)+'px';
     pathList.style.setProperty('--available',Math.max(90,dlg.getBoundingClientRect().bottom-pathList.getBoundingClientRect().top-66)+'px')
   }
 }
 click('#paths',()=>showPaths(pathList.hidden));
 dlg.addEventListener('pointerdown',e=>{if(!e.target.closest('.paths'))showPaths(false)},true);
 function drawPaths(){
   const {options,sources}=get().data;
   const roots=options.roots.map(r=>({...r,...sources[r.path]}));
   const enabled=roots.filter(r=>r.enabled);
   const hidden=new Set(s.omit);
   const checks=[];
   function check(label,checked,disabled,change){
     const row=el('label',''),input=el('input','');
     input.type='checkbox';input.checked=checked;input.disabled=disabled;
     input.onchange=()=>{change(input.checked);sync(true)};
     row.append(input,el('span',label));pathList.append(row);
     return input
   }
   pathList.replaceChildren();
   const all=check(L('全选','Select all'),false,!enabled.length,on=>{
     for(const r of enabled)on?hidden.delete(r.id):hidden.add(r.id)
   });
   const head=el('div','','path-head');
   const invert=button(L('反选','Invert'),()=>{
     for(const r of enabled)if(!hidden.delete(r.id))hidden.add(r.id);
     sync(true)
   });
   invert.type='button';invert.id='invertPaths';invert.disabled=!enabled.length;
   head.append(all.parentElement,invert);pathList.append(head);
   const items=el('div','','path-items');pathList.append(items);
   for(const [idx,r] of roots.entries()){
     const status=!r.enabled?L('（已停用）',' (disabled)'):!r.online?L('（离线）',' (offline)'):'';
     const input=check('',false,!r.enabled,on=>on?hidden.delete(r.id):hidden.add(r.id));
     const label=input.parentElement,tail=label.querySelector('span'),row=el('div','','path-row');
     tail.className='path-tail';tail.append(el('bdi',r.path));label.title=r.path+status;
     tail.before(el('span','['+(idx+1)+']','path-number'));
     if(status)label.append(el('small',status));
     const color=el('button','','path-color');color.type='button';
     const swatch=value=>color.style.setProperty('--swatch',value||'#dce3ee');
     swatch(colors[r.id]);
     color.title=L('分类边框颜色，右键恢复默认','Category border color. Right-click to reset');
     color.setAttribute('aria-label',color.title+' · '+r.path);
     color.setAttribute('aria-haspopup','dialog');
     color.onclick=()=>{
       palette=editColor(root,color,idx+1,colors[r.id],value=>{
         previewColor={id:r.id,value};swatch(value);paintTabs()
       },(save,value)=>{
         palette=null;previewColor=null;
         if(save){
           if(value)colors[r.id]=value;else delete colors[r.id];
           storeView()
         }
         swatch(colors[r.id]);paintTabs()
       })
     };
     color.oncontextmenu=e=>{e.preventDefault();delete colors[r.id];swatch();storeView();paintTabs()};
     row.append(label,color);items.append(row);
     checks.push([input,r])
   }
   function sync(changed){
     s.omit=roots.filter(r=>hidden.has(r.id)).map(r=>r.id).sort();
     const n=enabled.filter(r=>!hidden.has(r.id)).length;
     all.checked=n>0&&n===enabled.length;all.indeterminate=n>0&&!all.checked;
     for(const [input,r] of checks)input.checked=r.enabled&&!hidden.has(r.id);
     pathBtn.disabled=!enabled.length;
     pathBtn.classList.toggle('limited',n<enabled.length);
     pathBtn.textContent=L('路径筛选','Paths')+' '+n+'/'+enabled.length+' ▾';
     if(changed){
       storeView();clearTimeout(debounce);tabs();render()
     }
   }
   sync(false)
 }
 const viewport=createViewport(dlg,grid,createCard,syncCard);
 grid.setAttribute('role','list');
 function close(){viewer.close();dlg.close()}
 dlg.onclose=()=>{editor.dispose();stageObserver.disconnect();menus.dispose();tabObserver.disconnect();viewport.dispose();clearTimeout(timer);clearTimeout(debounce);window.removeEventListener('keydown',keys,true);window.removeEventListener('copy',copySelection,true);window.removeEventListener('resize',layout);host.remove();update()};
 click('#close',close);click('#back',()=>viewer.close());pop.onclick=()=>pop.close();
 for(const btn of [q('#back'),q('#close')]){
   btn.title='Esc';btn.setAttribute('aria-keyshortcuts','Escape')
 }
 dlg.showModal();
 // ComfyUI sees the shadow host instead of the focused text field.
 // Intercept before document listeners, even if focus fell back to the canvas.
 function guardGalleryPaste(e){
   if(!dlg.open||!host.isConnected)return;
   const target=e.composedPath()[0];
   // The crop dialog has its own capture handler for paired dimensions.
   const inside=target?.getRootNode?.()===root;
   if(inside&&target.closest?.('dialog.ratio-dialog[open]'))return;
   const shortcut=((e.ctrlKey||e.metaKey)&&(e.code==='KeyV'||e.key?.toLowerCase()==='v'))||
     (e.shiftKey&&e.key==='Insert');
   if(e.type!=='paste'&&!shortcut)return;
   e.stopImmediatePropagation();
   const editable=inside&&
     (target.isContentEditable||target.matches?.('input:read-write,textarea:read-write'));
   if(!editable)e.preventDefault()
 }
 const pasteGuard=new AbortController();
 dlg.addEventListener('close',()=>pasteGuard.abort(),{once:true});
 for(const type of ['keydown','keyup','paste'])
   window.addEventListener(type,guardGalleryPaste,{capture:true,signal:pasteGuard.signal});
 const menus=mountMenus({q,root,tools,notice,close,visible:r=>!s.omit.includes(r.source),refresh:async (changes={})=>{
   Object.assign(s,changes);if('flow' in changes)storeView();
   q('#sort').value=s.sort;q('[type=range]').value=s.cols;
   await reload(false,false,true);
 }});
 function pick(r){
   s.scroll=dlg.scrollTop;
   s.ids=[r.id];s.reset=id();
   if(viewer.open&&current===r&&draft){
     if(draft.crops[r.id]){
       s.crops[r.id]=draft.crops[r.id];s.ratios[r.id]=draft.ratios[r.id]
     }else{delete s.crops[r.id];delete s.ratios[r.id]}
   }
   if(!get().data.options.remember)s.scroll=0;
   save(s);close()
 }
 function marks(){
   for(const c of grid.children)c.setAttribute('aria-current',String(s.ids[0]===c.dataset.id));
   if(current)q('#star').textContent=get().stars.has(current.id)?T('♥　已收藏'):T('♡　收藏');
 }
 async function favorite(r){
   try{await action('favorite',r.id,!get().stars.has(r.id));tabs();
    if(s.fav){
      const index=list.indexOf(current);
      render();
      if(viewer.open){
        if(!list.length)viewer.close();
        else detail(list.includes(current)?current:list[Math.max(0,Math.min(index,list.length-1))])
      }
    }else for(const c of grid.children)if(c.dataset.id===r.id){
      const b=c.querySelector('.heart'),on=get().stars.has(r.id);b.classList.toggle('on',on);b.textContent=on?'♥':'♡'}
    marks()
   }catch(e){notice(e.message)}
 }
 const bar=q('.tab-row .categories'),extra=q('#overflow'),toggle=q('#expand');
 let expanded=false,tabButtons=[];
 function showExtra(){
   extra.hidden=!expanded||toggle.disabled;
   toggle.setAttribute('aria-expanded',String(!extra.hidden));
   const active=extra.querySelector('[aria-pressed=true]');
   toggle.classList.toggle('active',!!active);
   const caption=toggle.disabled?L('已显示全部分类','All categories visible'):(extra.hidden?L('展开','Show '):L('收起','Hide '))+L('更多分类','more categories')+' ('+extra.childElementCount+')'+(active?' · '+active.title:'');
   toggle.title=toggle.disabled?caption:caption+' · Tab';toggle.setAttribute('aria-label',caption);
 }
 function fitTabs(){
   if(!tabButtons.length||!host.isConnected)return;
   const top=extra.scrollTop;
   extra.replaceChildren();
   bar.replaceChildren(...tabButtons);
   const gap=parseFloat(getComputedStyle(q('.tab-row')).columnGap)||0;
   const width=q('.tab-row').getBoundingClientRect().width;
   const limit=width-toggle.getBoundingClientRect().width-gap;
   const left=bar.getBoundingClientRect().left;
   const ends=tabButtons.map(b=>b.getBoundingClientRect().right-left);
   const cut=ends.findIndex(right=>right>limit);
   toggle.disabled=cut<0;
   if(toggle.disabled)expanded=false;
   else extra.append(...tabButtons.slice(cut));
   showExtra();
   extra.scrollTop=top;
 }
 click('#expand',()=>{expanded=!expanded;showExtra()});
 const tabObserver=new ResizeObserver(fitTabs);
 tabObserver.observe(q('.tab-row'));
 root.querySelectorAll('link').forEach(link=>link.addEventListener('load',fitTabs));
 document.fonts.ready.then(fitTabs);
 function paintTabs(){
   const {options,sources}=get().data;
   const owners=new Map();
   for(const root of options.roots){
     const src=sources[root.path];
     if(!root.enabled||!src||s.omit.includes(src.id))continue;
     for(const c of src.labels)if(!owners.has(c))owners.set(c,src.id)
   }
   for(const b of tabButtons){
     const owner=owners.get(b.dataset.cat);
     const color=previewColor&&previewColor.id===owner?previewColor.value:colors[owner];
     b.style.borderColor=color||'';
     b.style.boxShadow=color?'inset 0 0 0 1px '+color:''
   }
 }
 function applySelection(cats){
   s.cat=cats.length===1?cats[0]:'';
   s.cats=cats.length>1?cats:[]
 }
 function chooseTab(e,cat,cats,fav){
   const values=new Set(chosen(s));
   s.fav=fav&&!s.fav;
   if(fav){values.clear();anchor=null}
   else if(e.shiftKey&&cats.includes(anchor)){
     const i=cats.indexOf(anchor),j=cats.indexOf(cat);
     const remove=values.has(cat);
     for(const c of cats.slice(Math.min(i,j),Math.max(i,j)+1))remove?values.delete(c):values.add(c)
   }else{
     const toggle=values.has(cat)&&(e.ctrlKey||e.metaKey||values.size===1);
     if(!e.ctrlKey&&!e.metaKey)values.clear();
     if(toggle)values.delete(cat);else values.add(cat);
     anchor=cat
   }
   applySelection(cats.filter(c=>values.has(c)));
   clearTimeout(debounce);s.sub='';s.q='';q('.search input').value='';
   storeFilter();tabs();render()
 }
 // null represents the Favorites tab, independent of the UI language.
 function orderedTabs(data,omit){
   const available=new Set([...visibleCategories(data,omit),null]);
   const saved=Array.isArray(view.tabOrder)?view.tabOrder:[];
   return [...saved.filter(c=>available.delete(c)),...available]
 }
 function enableDrag(b,cat){
   b.onpointerdown=e=>{
     if(e.button!==0||!e.isPrimary||e.pointerType==='touch')return;
     const {clientX:x,clientY:y,pointerId}=e;
     let moving,mark,after;
     function clearMark(){
       if(mark)delete mark.dataset.insert;
       mark=null
     }
     function finish(){
       clearMark();
       for(const item of tabButtons)item.classList.remove('moving');
       b.onpointermove=b.onpointerup=b.onpointercancel=b.onlostpointercapture=null;
       if(b.hasPointerCapture(pointerId))b.releasePointerCapture(pointerId)
     }
     function track(event){
       if(event.pointerId!==pointerId)return;
       const {clientX,clientY}=event;
       if(!moving){
         if(Math.hypot(clientX-x,clientY-y)<5)return;
         moving=tabTargets(cat);
         for(const item of tabButtons)item.classList.toggle('moving',moving.has(item.dataset.cat??null))
       }
       clearMark();
       const hit=root.elementFromPoint(clientX,clientY);
       if(toggle.contains(hit)&&!toggle.disabled){expanded=true;showExtra();return}
       const row=hit?.closest('.categories');
       if(!row)return;
       if(row===extra){
         const rect=row.getBoundingClientRect();
         if(clientY<rect.top+15)row.scrollTop-=12;
         if(clientY>rect.bottom-15)row.scrollTop+=12
       }
       let best=Infinity;
       for(const item of row.children){
         const rect=item.getBoundingClientRect();
         const dist=Math.hypot(Math.max(0,rect.left-clientX,clientX-rect.right),Math.max(0,rect.top-clientY,clientY-rect.bottom));
         if(dist<best){best=dist;mark=item;after=clientX>rect.left+rect.width/2}
       }
       if(mark)mark.dataset.insert=after?'after':'before'
     }
     b.setPointerCapture(pointerId);
     b.onpointermove=track;
     b.onpointercancel=b.onlostpointercapture=finish;
     b.onpointerup=event=>{
       if(event.pointerId!==pointerId)return;
       track(event);
       const target=mark;
       finish();
       if(!moving)return;
       // Suppress the click synthesized after releasing pointer capture.
       const block=event=>event.stopImmediatePropagation();
       b.addEventListener('click',block,true);
       setTimeout(()=>b.removeEventListener('click',block,true),0);
       if(!target)return;
       const order=orderedTabs(get().data,[]);
       const cut=order.indexOf(target.dataset.cat??null)+Number(after);
       const keep=c=>!moving.has(c);
       view.tabOrder=[...order.slice(0,cut).filter(keep),...order.filter(c=>moving.has(c)),...order.slice(cut).filter(keep)];
       storeView();tabs()
     }
   }
 }
 function tabs(){
   const {data,stars}=get();const counts=new Map(),hidden=new Set(s.omit);
   const rows=data.rows.filter(r=>!hidden.has(r.source)),order=orderedTabs(data,s.omit),cats=order.filter(c=>c!==null);
   if(!remembered&&chosen(s).length&&chosen(s).every(c=>data.cats.includes(c))){
     remembered={refs:categoryRefs(data,chosen(s))}
   }
   const wanted=remembered?restoreCategories(data,remembered.refs):chosen(s);
   applySelection(cats.filter(c=>wanted.includes(c)));
   const selected=new Set(chosen(s));
   if(!anchor||!cats.includes(anchor))anchor=chosen(s).at(-1)||null;
   for(const r of rows)counts.set(r.cat,(counts.get(r.cat)||0)+1);
   tabButtons=[];
   function tab(cat,label,n,fav=false){
     const b=button(label,e=>chooseTab(e,cat,cats,fav));
     if(!fav)b.dataset.cat=cat;
     enableDrag(b,fav?null:cat);
     b.oncontextmenu=e=>tabMenu(e,fav?null:cat);
     b.setAttribute('aria-pressed',String(fav?s.fav:selected.has(cat)));
     b.title=label;b.append(el('span',n));tabButtons.push(b);
   }
   for(const c of order){
     if(c===null)tab('',T('收藏'),rows.filter(r=>stars.has(r.id)).length,true);
     else tab(c,categoryName(c,data,s.omit),counts.get(c)||0)
   }
   paintTabs();fitTabs();
   const subs=[...new Set(rows.filter(r=>r.sub&&(!selected.size||selected.has(r.cat))&&(!s.fav||stars.has(r.id))).map(r=>r.sub.split('/')[0]))];
   const sub=q('#subcategory');sub.disabled=!subs.length;
   if(!subs.includes(s.sub))s.sub='';
   sub.replaceChildren(option(T('全部子目录'),''),...subs.map(v=>option(v,v)));sub.value=s.sub;
 }
 function layout(){
   q('#layout').classList.toggle('active',s.flow);
   viewport.resize(s.cols,s.flow)
 }
 async function reveal(r){
   try{await action('show',r.id)}
   catch{notice(L('无法定位图片，请检查文件和访问权限','Cannot reveal image. Check the file and permissions.'))}
 }
 // Resolve the next right click after removing the modal backdrop.
 pop.oncontextmenu=e=>{
   e.preventDefault();e.stopPropagation();
   if(e.target!==pop)return;
   pop.close();
   const target=root.elementFromPoint(e.clientX,e.clientY)?.closest('.card,.categories button');
   if(target&&(grid.contains(target)||tabButtons.includes(target)))target.oncontextmenu(e)
 };
 function showPopup(e){
    pop.showModal();
    pop.style.left=Math.max(0,Math.min(e.clientX,innerWidth-pop.offsetWidth-8))+'px';
    pop.style.top=Math.max(0,Math.min(e.clientY,innerHeight-pop.offsetHeight-8))+'px';
 }
 function item(t,fn){return button(t,()=>{pop.close();fn()})}
 function tabTargets(cat){
   const selected=chosen(s);
   return new Set(selected.includes(cat)?selected:[cat])
 }
 function moveTabs(targets,where){
   if(where==='reset')delete view.tabOrder;
   else{
     const order=orderedTabs(get().data,[]);
     const group=order.filter(c=>targets.has(c)),rest=order.filter(c=>!targets.has(c));
     view.tabOrder=where==='first'?[...group,...rest]:[...rest,...group]
   }
   storeView();tabs()
 }
 function hiddenOptions(data,targets){
   const options=structuredClone(data.options);
   const matched=new Set();
   for(const folder of options.roots){
     const src=data.sources[folder.path];
     if(!folder.enabled||!src)continue;
     const labels=new Map(src.labels.filter(c=>targets.has(c)).map(c=>[parts(c,data).base.toLowerCase(),c]));
     if(!labels.size)continue;
     const hidden=new Set(folder.hidden||[]);
     for(const name of src.categories){
       const label=labels.get(name.toLowerCase());
       if(label===undefined)continue;
       matched.add(label);hidden.add(name)
     }
     folder.hidden=[...hidden]
   }
   if(!targets.size||matched.size!==targets.size)throw Error(L('请刷新图库后重试','Refresh the library and try again'));
   return options
 }
 let hiding=false;
 async function hideTabs(targets){
   if(hiding)return;
   hiding=true;
   try{
     const {data}=get();
     const options=hiddenOptions(data,targets);
     notice(L('正在保存…','Saving…'));
     await post('save',{options,previous:data.options});
     if(!host.isConnected)return;
     await reload(false,false,true);
     if([...targets].every(c=>!get().data.cats.includes(c))){
       storeFilter();
       notice(L('已隐藏，可在「添加图片目录」中重新勾选','Hidden. Re-enable in Add image folder.'))
     }
   }catch(err){notice(err.message)}
   finally{hiding=false}
 }
 function tabMenu(e,cat){
   e.preventDefault();e.stopPropagation();
   const targets=tabTargets(cat);
   const count=targets.size>1?' ('+targets.size+')':'';
   pop.replaceChildren(
     item(L('置顶','Move to start')+count,()=>moveTabs(targets,'first')),
     item(L('置底','Move to end')+count,()=>moveTabs(targets,'last')),
     item(L('恢复默认排序','Reset tab order'),()=>moveTabs(targets,'reset'))
   );
   if(cat!==null){
     const hide=item(L('隐藏','Hide')+count,()=>hideTabs(targets));
     hide.disabled=hiding;
     pop.append(hide)
   }
   showPopup(e)
 }
 const confirmDelete=el('dialog','','trash-confirm');
 confirmDelete.setAttribute('aria-labelledby','trash-title');
 root.append(confirmDelete);
 let deleting=false;
 function requestDelete(r){
   if(!r||deleting||confirmDelete.open)return;
   const title=el('strong',L('删除图片？','Delete image?'));title.id='trash-title';
   const cancel=button(L('取消','Cancel'),()=>confirmDelete.close());
   const yes=button(L('确认删除','Delete image'),async()=>{
     if(deleting)return;
     deleting=true;confirmDelete.close();
     try{
       await post('trash_image',{id:r.id,version:r.v,confirmed:true});
       if(viewer.open&&current?.id===r.id)viewer.close();
       await reload(false,false,true);
       if(!get().byId.has(r.id))notice(L('已移入回收站','Moved to trash'))
     }catch(err){notice(err.message)}
     finally{deleting=false}
   },'trash-yes');
   const actions=el('div','','actions');actions.append(cancel,yes);
   confirmDelete.replaceChildren(title,el('p',L('将把以下原图从磁盘目录移入回收站。','The original file will be moved to the system trash.')),el('b',r.name),el('small',r.path),actions);
   confirmDelete.showModal();cancel.focus()
 }
 function context(e,r){
    e.preventDefault();
    const copy=async v=>{try{await navigator.clipboard.writeText(v);notice(T('已复制'))}catch{notice(T('浏览器未授予剪贴板权限'))}};
    pop.replaceChildren(item(T('使用此图片'),()=>pick(r)),item(T('查看原图'),()=>detail(r)),item(get().stars.has(r.id)?T('取消收藏'):T('收藏'),()=>favorite(r)),item(T('打开文件所在位置'),()=>reveal(r)),item(T('复制完整路径'),()=>copy(r.path)),item(T('复制文件名'),()=>copy(r.name)),item(L('复制像素比','Copy aspect ratio'),()=>copy(r.w+':'+r.h)),item(T('复制图片'),async()=>{
      try{const pic=new Image();pic.src=url(r);await pic.decode();const c=document.createElement('canvas');c.width=pic.naturalWidth;c.height=pic.naturalHeight;c.getContext('2d').drawImage(pic,0,0);
      const blob=await new Promise(ok=>c.toBlob(ok));await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);notice('已复制图片')}catch{notice(T('图片复制失败，请检查剪贴板权限'))}
    }));
    pop.append(button(L('删除图片','Delete image'),()=>{pop.close();requestDelete(r)},'trash-item'));
    showPopup(e)
 }
 function syncCard(c,r){
   const heart=c.querySelector('.heart'),on=get().stars.has(r.id);
   heart.classList.toggle('on',on);heart.textContent=on?'♥':'♡';
   c.setAttribute('aria-current',String(s.ids[0]===r.id));
   c.querySelector('.card-cat').textContent=categoryName(r.cat,get().data,s.omit)
 }
 function createCard(r){
     const c=el('div','','card');c.tabIndex=0;c.dataset.id=r.id;c.title=r.path;
     const pic=el('img','');pic.loading='lazy';pic.decoding='async';pic.src=url(r,true);pic.width=r.w;pic.height=r.h;pic.alt=r.name;
     const info=el('div','','card-info card-heading');info.append(el('h3',r.name),el('span','','card-cat'));
     c.append(pic,info,button(T('使用'),()=>pick(r),'use'),button('',()=>favorite(r),'heart'));
     c.setAttribute('role','listitem');syncCard(c,r);
     c.onclick=e=>{if(!e.target.closest('.card-info')||!selectedText())detail(r)};
     c.oncontextmenu=e=>{if(!selectedText())context(e,r)};
     c.onkeydown=e=>{if(e.target===c&&e.key==='Enter')detail(r)};
     return c
 }
 function render(action='',first=false){
   const {data,stars}=get();
   const key=JSON.stringify([tools.filterKey,chosen(s).slice().sort(),s.fav,s.omit,s.sub,s.q.trim().toLowerCase()]);
   const entry=viewport.display({key,sort:s.sort,action,filter:()=>filtered(s),rows:data.rows,
     stars:s.fav?stars:null,columns:s.cols,flow:s.flow,remember:data.options.remember,
     initial:first?s.scroll:0,fresh:action==='refresh'});
   list=entry.list;
   q('#sort').value=entry.order?'shuffled':s.sort;
   q('#layout').classList.toggle('active',s.flow);
   q('#status').textContent=L('共 '+list.length+' 张',list.length+' images');
 }
 async function reload(first=false,force=true,fresh=false){
   const msg=q('#msg');msg.textContent=T('正在读取图库…');
   const end=progress(msg);
   try{
     await read(force,fresh);
     translate(root);menus.relabel();paintNight();
     const {data}=get();msg.textContent=data.errors.join('\n');
     if(!data.configured){
       msg.replaceChildren(el('h3',L('添加第一组图片','Set up your library')),el('p',L('选择图片根目录，一级子文件夹会成为分类。','Choose a folder. Its immediate subfolders become categories.')),button(L('＋ 添加图片目录','＋ Add folder'),()=>menus.open('add'),'primary'))
     }
     if(data.warnings?.length)msg.prepend(el('p',data.warnings.join('\n')));
     drawPaths();tabs();render('refresh',first);
   }catch(e){msg.textContent=e.message}finally{end()}
 }
 click('#refresh',()=>reload());click('#dice',()=>{
   clearTimeout(debounce);
   if(filtered(s).length<2){render();notice(T('至少需要两张图片才能打乱顺序'));return}
   render('shuffle')
 });
 q('.search input').value=s.q;q('.search input').oninput=e=>{s.q=e.target.value;clearTimeout(debounce);debounce=setTimeout(render,120)};
 q('#sort').value=s.sort;q('#sort').onchange=e=>{s.sort=e.target.value;render('sort')};
 q('#subcategory').onchange=e=>{s.sub=e.target.value;storeFilter();render()};
 const size=q('[type=range]');
 size.value=Number.isInteger(s.cols)?s.cols:6;
 s.cols=size.valueAsNumber;
 size.oninput=()=>{s.cols=size.valueAsNumber;layout();storeView()};
 let wheelDelta=0,lastWheel=0;
 dlg.addEventListener('wheel',e=>{
   if(!(e.ctrlKey||(isMac&&e.metaKey))||!e.deltaY||e.target.closest('.popup,#overflow'))return;
   e.preventDefault();
   e.stopPropagation();
   // Combine small trackpad movements into a single slider step.
   if(e.timeStamp-lastWheel>200||wheelDelta*e.deltaY<0)wheelDelta=0;
   lastWheel=e.timeStamp;
   wheelDelta+=e.deltaY;
   if(!e.deltaMode&&Math.abs(wheelDelta)<40)return;
   wheelDelta=0;
   // Fewer columns means larger thumbnails.
   if(e.deltaY<0)size.stepDown();else size.stepUp();
   if(size.valueAsNumber!==s.cols)size.dispatchEvent(new Event('input'))
 },{passive:false});
 click('#layout',()=>{s.flow=!s.flow;layout();storeView()});
 let remaining=null;
 let drawing=false;
 async function randomFromGrid(){
   if(drawing||!filtered(s).length)return;
   drawing=true;
   const scope=structuredClone(s);
   try{
     const result=await tools.nav('random',null,scope);
     if(!dlg.open||viewer.open||!result.id||!filtered(s).some(r=>r.id===result.id))return;
     save({...scope,ids:[result.id],reset:id()},false);
     close()
   }catch(e){notice(e.message)}finally{drawing=false}
 }
 // Only Use commits a viewer draft.
 const stage=q('.stage');
 let draft,revision=0;
 const dims=(w,h)=>{
   q('#spec').textContent=w+' × '+h+(editor.editing||draft.crops[current.id]
     ?L('　裁剪','　Crop'):'　'+(current.size/1048576).toFixed(2)+' MB')
 };
 function replacePreview(image){
   if(img!==image){img.replaceWith(image);img=image}
   img.draggable=false;img.hidden=false
 }
 function viewerLayout(){
   if(!viewer.open||!img.naturalWidth)return;
   const editing=editor.editing;
   // Keep the same image, transform and grid cell while toggling the overlay.
   drag=null;
   const crop=draft.crops[current.id];
   img.style.clipPath='';
   if(editing)editor.position();
   else if(crop){
     const [x,y,u,v]=crop,w=img.naturalWidth,h=img.naturalHeight;
     img.style.clipPath='inset('+[y,1-u,1-v,x].map(t=>Math.max(0,t)*100+'%').join(' ')+')';
     dims(Math.round(u*w)-Math.round(x*w),Math.round(v*h)-Math.round(y*h))
   }else dims(img.naturalWidth,img.naturalHeight);
   q('#tips').textContent=editing
     ?keyHints(L('拖动边框调整，方向键微调，Alt 对称缩放。双击或 Enter 确认，Esc 取消，X 清除。','Drag edges to resize. Arrows nudge, Alt scales symmetrically. Double-click or Enter to apply, Esc to cancel, X to clear.'))
     :L('双击裁剪，滚轮缩放，拖动平移。R 随机，← → 上一张或下一张，↑ ↓ 切换分类，S 收藏或取消，X 清除裁剪，Enter 使用，Esc 返回。','Double-click to crop. Scroll to zoom, drag to pan. R random, ← → previous or next, ↑ ↓ categories, S toggle favorite, X clear crop, Enter use, Esc back.')
 }
 const editor=attachCrop({
   root:viewer,box:stage,state:()=>draft,selected:()=>current?.id,
   layout:viewerLayout,setDimensions:dims,inViewer:true,commit:()=>{}
 });
 const stageObserver=new ResizeObserver(()=>{if(editor.editing)viewerLayout()});
 stageObserver.observe(stage);
 function detail(r){
   if(!r)return;
   q('#applyCrop').textContent=L('确认裁剪','Apply crop');q('#cancelCrop').textContent=L('取消','Cancel');
   if(!viewer.open){
     draft={crops:{...s.crops},ratios:{...s.ratios}};
     viewer.showModal()
   }
   remaining=null;showImage(r)
 }
 function resetImage(){
   ++revision;editor.setSource(null);drag=null;scale=1;dx=dy=0;
   img.hidden=true;img.style.cssText=''
 }
 viewer.onclose=()=>{
   if(viewer.open)return;
   resetImage();draft=null;remaining=null;current=null
 };
 async function showImage(r){
   // The gallery edits a copy. Switching images discards the previous draft.
   if(r.id!==(current?.id??s.ids[0])){
     s.crops={};s.ratios={};
     draft={crops:{},ratios:{}}
   }
   resetImage();current=r;
   const ticket=revision;
   q('aside b').textContent=r.name;q('#path').textContent=r.path;
   q('#num').textContent=(list.indexOf(r)+1)+' / '+list.length+'　'+categoryName(r.cat,get().data,s.omit);
   q('#spec').textContent=r.w+' × '+r.h+'　'+(r.size/1048576).toFixed(2)+' MB';
   q('#tips').textContent='';marks();
   const source=new Image();source.draggable=false;source.src=url(r);
   try{
     await source.decode();
     if(revision!==ticket||!viewer.open)return;
     replacePreview(source);
     await editor.setSource(source);
     if(ticket===revision&&viewer.open&&!editor.editing)viewerLayout()
   }catch{
     if(ticket===revision)q('#tips').textContent=T('无法预览，请刷新图库')
   }
 }
 function randomPreview(){
   if(list.length<2)return;
   const dedup=get().data.options.dedup;
   if(!dedup||!remaining)remaining=list.filter(r=>r!==current);
   // After a manual step, the last undrawn image might be the current one.
   if(!remaining.length||(remaining.length===1&&remaining[0]===current))remaining=list.slice();
   const n=remaining.length;
   let index=Math.floor(Math.random()*n);
   if(remaining[index]===current)index=(index+1+Math.floor(Math.random()*(n-1)))%n;
   showImage(remaining.splice(index,1)[0])
 }
 function move(n){
   if(editor.editing||list.length<2)return;
   showImage(list[(list.indexOf(current)+n+list.length)%list.length])
 }
 function stepCategory(n){
   const {data,stars}=get(),visible=data.rows.filter(r=>!s.omit.includes(r.source));
   const nonempty=new Set(visible.map(r=>r.cat));
   if(visible.some(r=>stars.has(r.id)))nonempty.add(null);
   const cats=orderedTabs(data,s.omit).filter(c=>nonempty.has(c));
   if(cats.length<2)return;
   const index=cats.indexOf(s.fav?null:current.cat);
   const cat=cats[(index+n+cats.length)%cats.length];
   applySelection(cat===null?[]:[cat]);s.fav=cat===null;anchor=cat;
   s.sub=s.q=q('.search input').value='';clearTimeout(debounce);
   storeFilter();tabs();render();detail(list[0])
 }
 click('#prev',()=>move(-1));click('#next',()=>move(1));click('#star',()=>favorite(current));
 click('#use',()=>pick(current));click('#reveal',()=>reveal(current));
 click('#applyCrop',()=>editor.confirmForQueue());click('#cancelCrop',()=>editor.cancel());
 function transform(){img.style.transform='translate('+dx+'px,'+dy+'px) scale('+scale+')'}
 function zoom(e){
   e.preventDefault();scale=Math.min(10,Math.max(1,scale*Math.exp(-e.deltaY*.001)));
   if(scale===1)dx=dy=0;transform();editor.position()
 }
 stage.onwheel=zoom;
 stage.onpointerdown=e=>{
   if(e.target!==img||editor.editing||e.button!==0)return;
   drag={x:e.clientX,y:e.clientY,dx,dy};img.setPointerCapture(e.pointerId)
 };
 stage.onlostpointercapture=()=>drag=null;
 stage.onpointermove=e=>{
   if(!drag||editor.editing)return;
   dx=drag.dx+e.clientX-drag.x;dy=drag.dy+e.clientY-drag.y;transform()
 };
 function selectedText(){
   const sel=root.getSelection?.()||window.getSelection();
   if(!sel||sel.isCollapsed||!root.contains(sel.anchorNode)||!root.contains(sel.focusNode))return '';
   return sel.toString()
 }
 function copySelection(e){
   if(!host.isConnected||root.activeElement?.matches('input,textarea'))return;
   const text=selectedText();
   if(!text||!e.clipboardData)return;
   e.stopImmediatePropagation();e.preventDefault();
   e.clipboardData.clearData();e.clipboardData.setData('text/plain',text)
 }
 window.addEventListener('copy',copySelection,true);
 function keys(e){
   if(!host.isConnected||!dlg.open||e.isComposing)return;
   if(confirmDelete.open){
     if(e.key==='Escape'){e.preventDefault();confirmDelete.close()}
     if(e.key==='Tab'||e.key==='Delete')e.preventDefault();
     e.stopImmediatePropagation();return
   }
   if(e.key==='Tab'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
     e.preventDefault();e.stopImmediatePropagation();
     if(!e.repeat&&!e.shiftKey&&!viewer.open&&!palette&&!pop.open&&!q('#panel').open&&
        pathList.hidden&&q('#menu-preview').hidden&&!toggle.disabled)toggle.click();
     return
   }
   if(viewer.open&&editor.editing){
     if(editor.key(e))return;
     if(e.code==='KeyX'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&get().data.options.keys){
       e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)editor.clear()
     }
     return
   }
   if(e.key==='Escape'){
     // Suppress native dialog cancellation so a single keypress only leaves one layer.
     e.preventDefault();e.stopImmediatePropagation();
     if(e.repeat)return;
     if(palette)palette.cancel();
     else if(pop.open)pop.close();
     else if(q('#panel').open)menus.dismiss();
     else if(viewer.open)q('#back').click();
     else if(menus.closePreview(true))return;
     else if(!pathList.hidden){showPaths(false);pathBtn.focus()}
     else q('#close').click();
     return
   }
   if(palette||pop.open||q('#panel').open)return;
   if(root.activeElement?.matches('input,textarea,select,[contenteditable]')||e.ctrlKey||e.metaKey||e.altKey)return;
   if((e.key==='Delete'||e.code==='KeyS')&&!e.shiftKey){
     e.preventDefault();e.stopImmediatePropagation();
     if(e.repeat||!pathList.hidden||!q('#menu-preview').hidden)return;
     const row=viewer.open?current:get().byId.get(grid.querySelector('.card:hover')?.dataset.id);
     if(row){
       if(e.key==='Delete')requestDelete(row);
       else favorite(row)
     }
     return
   }
   if(!get().data.options?.keys)return;
   if(viewer.open){
    if(e.code==='KeyR'||e.key.toLowerCase()==='r'){if(!e.repeat)randomPreview()}
    else if(e.key==='ArrowLeft')move(-1);
    else if(e.key==='ArrowRight')move(1);
    else if(e.key==='ArrowUp'||e.key==='ArrowDown')stepCategory(e.key==='ArrowUp'?-1:1);
    else if(e.code==='KeyX'){if(!e.repeat)editor.clear()}
    else if(e.key==='Enter'){if(!e.repeat)pick(current)}
    else return;
   }else if(e.key==='/')q('.search input').focus();
   else if(e.code==='KeyH')menus.open('recent');
   else if(e.code==='KeyR'){if(!e.repeat)randomFromGrid()}
   else return;
   e.preventDefault();e.stopImmediatePropagation()
 }
 translate(root);paintNight();
 window.addEventListener('keydown',keys,true);window.addEventListener('resize',layout);
 reload(true,get().data.options?.autoScan??true).then(()=>{if(tools.panel&&host.isConnected)menus.open(tools.panel)});
}

