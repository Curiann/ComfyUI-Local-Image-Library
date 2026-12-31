import {L,T,keyHints,post,progress} from './ui.js';

const make=(tag,text,cls='')=>{
 const el=document.createElement(tag);el.className=cls;
 if(text!=null)el.textContent=text;
 return el
};
function button(label,run,cls=''){
 const b=make('button',label,cls);b.type='button';b.onclick=run;return b
}
export function mountMenus({q,tools,notice,close,refresh,visible}){
 const nav=q('#menubar'),panel=q('#panel'),gallery=q('.library');
 const {get,url}=tools;
 let previous,opts,defaults,stats,busy=false,selected=0,sections,loading,revision=0;
 let lastPage={},folderInput=null;
 const top=make('div',null,'panel-head'),tabs=make('nav',null,'panel-tabs');
 const main=make('div',null,'panel-main'),side=make('nav',null,'side'),body=make('div',null,'panel-body');
 const foot=make('div',null,'panel-foot'),info=make('div',null,'feedback');
 const dismiss=()=>{if(!busy)panel.close()};
 const error=e=>{if(panel.open)info.textContent=e.message;else notice(e.message)};
 const safe=fn=>async(...args)=>{try{await fn(...args)}catch(e){error(e)}};
 const x=button('×',dismiss,'dismiss');
 top.append(tabs,x);main.append(side,body);panel.append(top,main,info,foot);
 panel.oncancel=e=>{if(busy)e.preventDefault()};
 const preview=make('div',null,'popup menu-preview');
 preview.id='menu-preview';preview.hidden=true;
 let active=null,hoverTimer;
 function closePreview(restoreFocus=false){
   clearTimeout(hoverTimer);
   if(!active)return false;
   const trigger=active;active=null;
   trigger.setAttribute('aria-expanded','false');
   preview.hidden=true;
   if(restoreFocus)trigger.focus({preventScroll:true});
   return true
 }
 function showPreview(trigger){
   clearTimeout(hoverTimer);
   if(active===trigger||panel.open||!gallery.open||!trigger.isConnected)return;
   closePreview();
   active=trigger;
   const [name,items]=sections[trigger.dataset.section];
   trigger.setAttribute('aria-expanded','true');
   preview.setAttribute('aria-label',name);
   preview.replaceChildren();
   for(const [op,label] of Object.entries(items)){
     const item=button(label,safe(()=>open(op)));
     item.dataset.op=op;
     if(op==='recent')item.append(make('small','H'));
     preview.append(item)
   }
   preview.hidden=false;
   const bounds=gallery.getBoundingClientRect(),left=nav.getBoundingClientRect().left;
   const right=bounds.left+gallery.clientWidth-8;
   preview.style.left=Math.max(bounds.left+8,Math.min(trigger.getBoundingClientRect().left,right-preview.offsetWidth))-left+'px'
 }
 function bindPreview(trigger){
   trigger.setAttribute('aria-controls',preview.id);
   trigger.setAttribute('aria-expanded','false');
   trigger.onpointerenter=e=>{
     if(e.pointerType==='touch'||e.buttons)return;
     clearTimeout(hoverTimer);
     hoverTimer=setTimeout(()=>showPreview(trigger),active?85:150)
   };
   trigger.onkeydown=e=>{
     if(!['ArrowDown','ArrowUp'].includes(e.key))return;
     e.preventDefault();showPreview(trigger);
     (e.key==='ArrowDown'?preview.firstElementChild:preview.lastElementChild)?.focus()
   }
 }
 preview.onkeydown=e=>{
   const items=[...preview.children],i=items.indexOf(e.target);
   if(i<0||!['ArrowDown','ArrowUp'].includes(e.key))return;
   e.preventDefault();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
 };
 nav.onkeydown=e=>{
   if(e.key!=='Enter'||e.isComposing||e.target.tagName!=='BUTTON')return;
   e.preventDefault();e.stopPropagation();
   if(!e.repeat)e.target.click()
 };
 preview.onpointerenter=()=>clearTimeout(hoverTimer);
 nav.onpointerleave=()=>{
   clearTimeout(hoverTimer);
   hoverTimer=setTimeout(()=>closePreview(),180)
 };
 nav.onfocusout=e=>{if(!nav.contains(e.relatedTarget))closePreview()};
 gallery.addEventListener('pointerdown',e=>{if(!nav.contains(e.target))closePreview()},true);
 function relabel(){
   closePreview();
   sections={
     settings:[L('设置','Settings'),{
       general:L('基本设置','General'),add:L('添加图片目录','Add image folder'),browse:L('浏览设置','Browsing'),
       shuffle:L('随机与历史','Random & history'),prompt:L('提示词设置','Prompt'),cache:L('缓存管理','Cache'),
       plugin:L('打开插件位置','Open plugin location')}],
     history:[L('历史','History'),{recent:L('最近使用','Recent images')}],
     help:[L('帮助','Help'),{
       guide:L('使用说明','Quick guide'),shortcuts:L('快捷键说明','Keyboard shortcuts'),about:L('关于','About')}]
   };
   nav.replaceChildren();tabs.replaceChildren();
   x.setAttribute('aria-label',T('关闭'));
   for(const [id,[name,items]] of Object.entries(sections)){
     for(const target of [nav,tabs]){
       const b=button(name,safe(()=>open((panel.open&&lastPage[id])||Object.keys(items)[0])));
       b.dataset.section=id;
       if(target===nav)bindPreview(b);
       target.append(b)
     }
   }
   nav.append(preview)
 }
 function frame(section,op){
   const [label,items]=sections[section];
   lastPage[section]=op;
   panel.setAttribute('aria-label',label);
   panel.className='panel '+(op==='add'?'folders':section==='settings'?'preferences':section);
   for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.section===section));
   if(side.dataset.section!==section){
     side.dataset.section=section;side.replaceChildren();
     for(const [key,name] of Object.entries(items)){
       const b=button(name,safe(()=>open(key)));b.dataset.op=key;
       if(key==='recent')b.append(make('small','H'));
       side.append(b)
     }
   }
   for(const b of side.children){
     if(b.dataset.op===op)b.setAttribute('aria-current','page');
     else b.removeAttribute('aria-current')
   }
   info.textContent='';body.replaceChildren();body.scrollTop=0;foot.replaceChildren();
   if(!panel.open)panel.showModal()
 }
 function shortcutNote(){return note(keyHints(L('Ctrl + 滚轮　上滚放大缩略图，下滚缩小\nCtrl + 点击　增减单个分类\nShift + 点击　连续选择或取消\n← →　切图或后退、前进\n↑ ↓　切换分类\nR　节点或大图内随机一张　　H　最近使用\nS　收藏　　X　清除裁剪　　/　搜索\nEsc　大图返回图库，图库内关闭窗口\n双击节点预览或大图进入裁剪。Enter 确认，Esc 取消，Alt 对称缩放。\n大图仅按 R 随机，← → 始终按当前排序切图。确认裁剪后再按 Enter 使用。','Ctrl + wheel  Scroll up for larger thumbnails, down for smaller ones\nCtrl + click  Toggle categories\nShift + click  Select or remove a range\n← →  Browse or go back / forward\n↑ ↓  Switch category\nR  Random in node or viewer    H  Recent images    S  Favorite\nX  Clear crop    /  Search\nEsc  Return to the gallery or close it\nDouble-click either preview to crop. Enter applies, Esc cancels, Alt scales symmetrically.\nIn the viewer, only R picks randomly. ← / → follow gallery order. Press Enter again to use the crop.')))}
 function note(text){return make('p',text,'note')}
 function footer(saveText,saveFn){
   foot.append(button(L('取消','Cancel'),dismiss),button(saveText,safe(saveFn),'primary'))
 }
 async function save(){
   if(busy)return;
   busy=true;panel.classList.add('busy');info.textContent=L('正在保存…','Saving…');
   const end=progress(info);
   try{
     const out=await post('save',{options:opts,previous});
     const changed={};for(const k of ['flow','sort'])if(previous[k]!==out.options[k])changed[k]=out.options[k];
     if(Object.keys(changed).length)tools.preference(changed);
     await refresh(changed);
     panel.close();notice(L('已保存并刷新','Saved and refreshed'))
   }finally{end();busy=false;panel.classList.remove('busy')}
 }
 function folders(){
   const path=make('input');path.id='folderPath';path.type='text';path.placeholder=L('粘贴图片根目录的完整路径','Paste the full path to your image folder');
   path.value=folderInput?.value||'';folderInput=path;
   const row=make('div',null,'path-entry'),table=make('div',null,'folder-list'),cats=make('div',null,'cat-list'),controls=make('div',null,'folder-tools');
   const choose=button(L('浏览…','Browse…'),safe(async()=>{
     choose.disabled=true;
     try{const o=await post('picker');if(o.path)path.value=o.path}
     finally{choose.disabled=false}
   }));
   const roots=opts.roots;
   selected=Math.max(0,Math.min(selected,roots.length-1));
   const bar=make('div',null,'cat-head');
   let shownPath;
   function checks(){
     const r=roots[selected];
     const names=stats[r?.path]?.categories||[];
     const hidden=new Set([...(r?.hidden||[]),...opts.disabled]);
     const offset=shownPath===r?.path?cats.scrollTop:0;
     shownPath=r?.path;
     cats.replaceChildren();
     const all=button(L('全选','All'),()=>{r.hidden=[];checks()});
     const none=button(L('全不选','None'),()=>{r.hidden=names.slice();checks()});
     all.disabled=none.disabled=!names.length;
     bar.replaceChildren(make('b',L('显示的分类','Visible categories')),all,none);
     for(const n of names){
       const c=make('input');c.type='checkbox';c.checked=!hidden.has(n);
       c.onchange=()=>{if(c.checked)hidden.delete(n);else hidden.add(n);r.hidden=[...hidden]};
       const label=make('label');label.title=n==='未分类'?T(n):n;
       label.append(c,make('span',label.title));cats.append(label)
     }
     cats.scrollTop=offset
   }
   function render(revealSelected=false){
     const offset=table.scrollTop;
     table.replaceChildren();controls.replaceChildren();
     if(!roots.length)table.append(note(L('尚未添加目录。','No folders yet.')));
     roots.forEach((r,i)=>{
       const line=make('div',null,'folder-row'+(i===selected?' selected':''));
       const enable=make('input');enable.type='checkbox';enable.checked=r.enabled;
       enable.onchange=()=>{r.enabled=enable.checked;selected=i;render()};
       const desc=stats[r.path];
       const name=button('',()=>{selected=i;path.value='';render()},'folder-name');name.title=r.path;
       const tail=make('span',null,'path-tail');tail.append(make('bdi',r.path));
       name.append(make('span','['+(i+1)+']','path-number'),tail);
       const status=make('span',!r.enabled?L('已停用','Disabled'):!desc?L('待扫描','Pending'):!desc.online?L('离线','Offline'):desc.count==null?L('待扫描','Pending'):desc.count+L(' 张',' images'),desc?.online===false?'offline':'');
       line.append(enable,name,make('small',(desc?.categories?.length??'–')+L(' 个分类',' categories')),status);
       table.append(line);
     });
     const r=roots[selected];
     if(r){
       function swap(n){const j=selected+n;if(j<0||j>=roots.length)return;[roots[j],roots[selected]]=[roots[selected],roots[j]];selected=j;render(true)}
       const up=button('↑',()=>swap(-1)),down=button('↓',()=>swap(1));up.disabled=selected===0;down.disabled=selected===roots.length-1;
       const reveal=button(L('打开目录','Show folder'),safe(()=>post('open',{index:previous.roots.findIndex(x=>x.path===r.path)})));
       reveal.disabled=!previous.roots.some(x=>x.path===r.path);
       controls.append(up,down,button(L('替换路径','Replace path'),safe(async()=>{
         if(!path.value.trim()){path.value=r.path;path.select();info.textContent=L('修改上方路径后，再点一次「替换路径」','Edit the path above and click Replace path again');return}
         await apply(true)
       })),reveal,button(L('移除目录','Remove folder'),()=>{roots.splice(selected,1);selected=Math.max(0,selected-1);render(true)},'danger'))
     }
     checks();
     table.scrollTop=offset;
     if(revealSelected)table.querySelector('.selected')?.scrollIntoView({block:'nearest'})
   }
   async function apply(replace=false){
     const value=path.value.trim();if(!value){path.focus();throw Error(L('请粘贴或选择文件夹','Choose or paste a path'))}
     const item=await post('inspect',{path:value});
     if(!path.isConnected)throw Error(L('请返回目录管理重新添加','Reopen folders to add this path'));
     const norm=p=>/^[A-Za-z]:[\\/]/.test(p)?p.toLowerCase():p;
     if(roots.some((r,i)=>(!replace||i!==selected)&&norm(r.path)===norm(item.path)))throw Error(L('目录已添加','Folder already added'));
     stats[item.path]=item;
     const entry={path:item.path,enabled:true,hidden:[]};
     if(replace)roots[selected]=entry;else {roots.push(entry);selected=roots.length-1}
     path.value='';info.textContent='';render(true)
   }
   const addBtn=button(L('＋ 添加','＋ Add'),safe(()=>apply()),'primary');addBtn.id='addPath';
   path.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addBtn.click()}};
   row.append(path,choose,addBtn);
   for(const r of roots)r.hidden=[...new Set([...(r.hidden||[]),...opts.disabled])];
   opts.disabled=[];
   body.append(note(L('选择分类所在的上一级目录。','Choose the parent folder of your categories.')),row,table,controls,bar,cats);
   render(true);
   footer(L('保存并刷新','Save & refresh'),async()=>{
     if(path.value.trim())await apply();
     await save()
   });
   path.focus({preventScroll:true});
   for(const r of roots)if(!stats[r.path])post('inspect',{path:r.path}).then(result=>{stats[r.path]=result;if(table.isConnected)render()}).catch(()=>{})
 }
 function settings(tab){
   const page=make('div',null,'pref-page'),groups=sections.settings[1];
   body.append(page);
   function field(label,key,choices,range){
     const r=make('label'),input=make(choices?'select':'input');input.name=key;
     if(choices){
       for(const [v,name] of choices)input.add(new Option(name,v));
       input.value=opts[key];input.onchange=()=>opts[key]=typeof defaults[key]==='number'?+input.value:input.value
     }else if(range){
       input.type='number';input.min=range[0];input.max=range[1];input.value=opts[key];
       input.oninput=()=>opts[key]=+input.value
     }else{
       input.type='checkbox';input.checked=opts[key];input.onchange=()=>opts[key]=input.checked
     }
     r.append(make('span',label),input);page.append(r);return input
   }
   function promptSettings(){
     const source=field(L('提示词来源','Prompt source'),'prompt',[
       [0,L('自动读取（优先 TXT）','Automatic (prefer TXT)')],
       [5,L('提取文件名中自定义字符后的文字','Text after a custom separator')],
       [2,L('使用完整文件名（不含扩展名）','Full filename without extension')],
       [3,L('仅读取同名 TXT','Matching TXT only')],
       [4,L('关闭提示词输出','Disable prompt output')]
     ]);
     const separatorRow=make('div',null,'separator-row'),separator=make('input');
     const separatorLabel=make('label',L('自定义字符','Custom separator'));
     separatorLabel.htmlFor=separator.id='promptSeparator';
     const controls=make('div',null,'separator-controls');
     const refreshButton=button(L('刷新','Refresh'),preview,'prompt-refresh');
     refreshButton.title=L('刷新提示词预览（Enter）','Refresh prompt preview (Enter)');
     separator.type='text';separator.name='promptSeparator';separator.value=opts.promptSeparator??'';
     separator.placeholder=L('例如 _、# 或 作品名：','e.g. _, # or Title:');
     separator.autocomplete='off';separator.spellcheck=false;
     controls.append(separator,refreshButton);
     separatorRow.append(separatorLabel,controls);
     page.append(separatorRow);
     const stem=L('001-海边日落_白色灯塔','001-Coastal sunset_White lighthouse');
     const caption=L('夕阳下，白色灯塔矗立在海边的礁石上，海面泛着金色波光。','A white lighthouse stands on the rocky shore at sunset. Golden light ripples across the sea.');
     const demo=make('dl',null,'prompt-example');
     for(const [label,value] of [[L('示例图片','Sample image'),stem+'.png'],[L('同名 TXT','Matching TXT'),stem+'.txt'],[L('TXT 内容','TXT contents'),caption]]){
       demo.append(make('dt',label),make('dd',value))
     }
     const row=make('div',null,'prompt-heading');
     const title=L('示例输出预览','Sample output');
     row.append(make('b',title));
     const output=make('textarea',null,'prompt-output');
     output.readOnly=true;output.setAttribute('aria-label',title);
     const hint=make('div',null,'prompt-hint');
     hint.setAttribute('role','status');
     page.append(demo,row,output,hint);
     function preview(){
       const mode=Number(source.value);
       separator.disabled=refreshButton.disabled=mode!==0&&mode!==5;
       const sep=separator.value;
       const i=sep?stem.indexOf(sep):-1;
       const suffix=i<0?'':stem.slice(i+sep.length).trim();
       output.value='';output.scrollTop=0;
       output.placeholder=L('输出为空','Empty output');
       if(mode===4){
         hint.textContent=L('已关闭。prompt 接口将输出空字符串，图片照常输出。','Disabled. The prompt port returns an empty string. Image output is unchanged.')
       }else if(mode===0||mode===3){
         output.value=caption;
         hint.textContent=mode===0?L(
           '优先读取同名 TXT。找不到时，提取文件名中自定义字符第一次出现后的文字。示例无 TXT 时输出'+(suffix?'「'+suffix+'」。':'为空。'),
           'Reads the matching TXT first. Otherwise, uses the text after the first occurrence of the custom separator in the filename. Sample without TXT: '+(suffix||'empty')+'.'):
           L('仅读取同名 TXT。找不到时输出为空。','Reads only the matching TXT. No matching file means empty output.')
       }else if(mode===2){
         output.value=stem;
         hint.textContent=L('使用文件名，已去掉扩展名。','Using the filename without its extension.')
       }else{
         if(!sep)hint.textContent=L('试试输入 _，点击「刷新」后将得到「白色灯塔」。','Try _ and click Refresh to get “White lighthouse”.');
         else if(i<0)hint.textContent=L('示例文件名中没有这段字符，请检查大小写和空格。','Separator not found in the sample filename. Check capitalization and spaces.');
         else{
           output.value=suffix;
           hint.textContent=!output.value?L('匹配的字符后面没有文字。','No text follows the match.'):
             L('提取自定义字符第一次出现后的文字。','Using the text after the first match.')
         }
       }
     }
     separator.oninput=()=>{
       opts.promptSeparator=separator.value;
       output.value='';
       output.placeholder=L('待刷新','Preview pending');
       hint.textContent=L('点击「刷新」或按 Enter 查看结果。','Click Refresh or press Enter to preview.')
     };
     separator.onkeydown=e=>{
       if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
       e.preventDefault();e.stopPropagation();
       if(!e.repeat)preview()
     };
     source.addEventListener('change',preview);preview()
   }
   function show(name){
     page.replaceChildren(make('h3',groups[name]));
     if(name==='general'){
       field(L('界面语言','Language'),'lang',[['auto',L('跟随 ComfyUI','Follow ComfyUI')],['zh','简体中文'],['en','English']]);
       field(L('包含更深层子文件夹','Include nested folders'),'recursive');
       field(L('合并同名分类','Merge same-name categories'),'merge');
       field(L('打开图库时重新扫描','Rescan when opening gallery'),'autoScan');
       field(L('将快捷键应用到外部节点','Apply shortcuts to external nodes'),'keys');
     }else if(name==='browse'){

       field(L('默认使用瀑布流','Start in masonry view'),'flow');
       field(L('在分类标签后显示路径序号','Show path numbers on category tabs'),'showPathNumbers');
       field(L('记住浏览位置','Remember scroll position'),'remember');
       field(L('默认排序','Default sort'),'sort',['name','desc','mtime','ctime','size','area'].map(k=>[k,q('#sort option[value="'+k+'"]').textContent]))
     }else if(name==='shuffle'){
       field(L('每轮随机不重复','Shuffle without repeats'),'dedup');
       field(L('记录上限（10–2000）','Record limit (10–2000)'),'capacity',null,[10,2000]);
       field(L('重启后保留最近使用','Keep recent images across restarts'),'persist');
       field(L('随机模式下按 →','Right arrow in random mode'),'rightAction',[
         ['forward',L('先前进，再随机','Go forward, then shuffle')],
         ['random',L('始终随机','Always shuffle')]
       ]);
       page.append(note(L('每次点击运行，第一张使用节点当前预览。随机模式下，同一批从第二张开始随机，结束后停在最后实际使用的图片。\n← 返回上一张。默认按 → 先沿原路前进，走到最后才随机。选择「始终随机」后，→ 和 R 一样直接抽图。\n最近使用只记录运行时用过的图片。关闭重启保留后，已保存的记录会从磁盘移除。','Each Run starts with the current preview. Random mode draws from the second image in the batch and leaves the last result visible.\n← goes back. By default, → retraces your steps before drawing again. Always shuffle makes → draw immediately, like R.\nOnly images used in runs appear in Recent images. Turning off persistence removes saved records from disk.')))
     }else if(name==='prompt'){
       promptSettings()
     }else if(name==='cache'){
       field(L('缓存缩略图','Cache thumbnails'),'cache');field(L('上限 (MB)','Limit (MB)'),'limit',null,[32,102400]);
       const detail=note('…');const refreshCache=safe(async (clear,stale=false)=>{
         const result=await post('cache',{clear,stale});
         detail.textContent=result.count+L(' 张缩略图 · ',' thumbnails · ')+(result.bytes/1048576).toFixed(1)+' MB'+(stale?L(' · 已清理 ',' · Removed ')+result.removed:'')
       });
       const choices=make('div');choices.className='cache-controls';
       function controls(){
         choices.replaceChildren(
           button(L('清理失效缩略图','Remove stale thumbnails'),()=>ask(true)),
           button(L('清理缩略图缓存','Clear thumbnail cache'),()=>ask(false)))
       }
       function ask(stale){
         const question=stale?L('清理当前扫描范围外的缩略图（含隐藏分类）？','Remove previews outside this scan, including hidden categories?')
                         :L('清理全部缩略图？','Remove all cached previews?');
         choices.replaceChildren(note(question),button(T('取消'),controls),
           button(L('确认清理','Confirm'),async()=>{
             choices.replaceChildren(note(L('正在清理…','Cleaning…')));
             try{await refreshCache(!stale,stale)}finally{controls()}
           },'danger'))
       }
       page.append(detail,choices);controls();refreshCache(false)
     }
   }
   show(tab);
   foot.append(button(L('恢复默认偏好','Reset preferences'),()=>{opts={...defaults,roots:opts.roots,disabled:opts.disabled};show(tab)},'reset-prefs'));
   footer(L('保存设置','Save settings'),async()=>{
     if(folderInput?.value.trim()){
       await open('add');
       info.textContent=L('还有待添加的路径，请核对后保存或清空输入框。','Review or clear the pending folder before saving.');
       return
     }
     await save()
   })
 }
 function guide(){
   const page=make('div',null,'guide'),tree=make('div'),tips=make('div');
   page.append(tree,tips);
   const topic=(target,zh,en,cn,english)=>target.append(make('h4',L(zh,en)),note(keyHints(L(cn,english))));
   topic(tree,'应该选哪一级目录？','Which folder should I add?',
     '想让 2D 和 3D 成为分类，就在「设置 → 添加图片目录」中选择它们共同的上一级「图库」。其他磁盘的图库可以分别添加。',
     'For 2D and 3D tabs, choose their parent Library under Settings → Add image folder. Add libraries on other drives separately.');
   tree.append(make('pre',L(
     '图库  ← 添加这一层\n├─ 封面.jpg          → 未分类\n├─ 2D               → 分类\n│  ├─ 草图.png       → 2D 直属图片\n│  └─ 夜景           → 子目录\n│     └─ 月亮.png\n└─ 3D               → 分类\n   └─ 夜景           → 同名子目录\n      └─ 城市.jpg',
     'Library  ← add this folder\n├─ Cover.jpg        → Uncategorized\n├─ 2D               → category\n│  ├─ Sketch.png    → directly in 2D\n│  └─ Night         → subfolder\n│     └─ Moon.png\n└─ 3D               → category\n   └─ Night         → same subfolder name\n      └─ City.jpg')));
   tree.append(note(L('只有直接放在「图库」里的散图归入「未分类」。如果改选 2D 作为根目录，夜景会变成分类，草图.png 会变成未分类。','Only files directly inside Library are uncategorized. If you add 2D instead, Night becomes a category and Sketch.png becomes uncategorized.')));
   topic(tips,'「全部子目录」显示哪些图？','What does All subfolders include?',
     '选中 2D 时，「全部子目录」显示草图和月亮。改选「夜景」只显示月亮。同时选中 2D、3D 时，同名的「夜景」合成一项，选它可以看到月亮和城市。若只见直属图片，请检查「基本设置 → 包含更深层子文件夹」。',
     'In 2D, All subfolders includes Sketch and Moon. Choose Night for Moon alone. Select both 2D and 3D and the single Night option includes Moon and City. If nested images are missing, check General → Include nested folders.');
   topic(tips,'怎样临时缩小范围？','How can I narrow the results?',
     'Ctrl 点击增减分类，Shift 点击连续选择或取消。取消所有分类后，显示勾选路径内的所有分类。「路径筛选」可临时隐藏整个来源，标签后的 [1]、[2] 对应目录序号。',
     'Ctrl-click toggles a category. Shift-click toggles a range. With no tabs selected, all categories from checked paths appear. Use the path filter to hide a source. [1] and [2] refer to folder numbers.');
   topic(tips,'随机排序、R 和运行有什么区别？','Shuffle, R and Run',
     '随机排序只打乱图库列表。大图按 R 随机预览，左右键仍按列表顺序切换。节点每次运行都从当前图开始，想先换一张可在节点按 R。仅预览的图片不会进入「最近使用」。',
     'Shuffle rearranges the gallery. In the viewer, R draws a random preview while arrows follow the list. Each Run starts with the node preview. Press R on the node to change it first. Previewing alone does not add a recent image.');
   topic(tips,'如何保留裁剪？','Keeping a crop',
     '双击进入裁剪。每次选比例都会按原图重新取最大居中选区。自定义比例可用 Tab 切换宽高，也可直接粘贴 1920×1080。大图确认裁剪后，再点「使用此图片」才会传回节点。',
     'Double-click to crop. Each ratio starts with the largest centered selection. Tab switches custom width and height, or paste 1920×1080. After confirming in the viewer, choose Use image to send the crop to the node.');
   body.append(page)
 }
 async function recentImages(){
   const ticket=revision;
   const {items}=await tools.nav('recent');
   if(!panel.open||ticket!==revision)return;
   const cards=make('div',null,'trail');
   body.append(note(L('这里显示当前节点运行时使用过的图片。点击图片可再次使用。','Images used in recent runs of this node. Select an image to use it again.')),cards);
   for(const v of items.slice().reverse()){
     const r=get().byId.get(v.id);if(!r||!visible(r))continue;
     const card=button('',safe(()=>{tools.useRecent(v.id);panel.close();close()}));
     const img=make('img');img.loading='lazy';img.src=url(r,true);
     const time=new Date(v.time).toLocaleString();
     card.title=r.name+' · '+time;
     card.append(img,make('b',r.name),make('small',time));cards.append(card)
   }
   if(!cards.childElementCount)cards.append(note(L('暂无记录','No entries yet')));
   const clear=button(L('清除最近使用','Clear recent images'),()=>{
     const confirm=button(L('确认清空','Confirm clear'),safe(async()=>{
       confirm.disabled=true;
       try{
         await tools.nav('clear_recent');
         if(ticket===revision&&panel.open)await open('recent')
       }finally{confirm.disabled=false}
     }),'danger');
     foot.replaceChildren(button(L('取消','Cancel'),actions),confirm)
   },'danger clear-current');
   clear.disabled=!items.length;
   function actions(){foot.replaceChildren(clear,button(T('关闭'),dismiss,'recent-close'))}
   actions()
 }
 async function open(op){
   closePreview(preview.matches(':focus-within'));
   if(busy)return;
   const section=Object.keys(sections).find(key=>Object.hasOwn(sections[key][1],op));
   if(!section)return;
   if(op==='plugin')return post('open');
   const ticket=++revision;
   if(!panel.open){
     lastPage={};folderInput=null;loading=null;opts=null;side.dataset.section=''
   }
   frame(section,op);
   if(section==='settings'){
     if(!opts){
       const pending=loading??=post('options');
       let item;
       try{item=await pending}
       catch(e){
         if(loading===pending)loading=null;
         if(ticket===revision&&panel.open)error(e);
         return
       }
       if(!panel.open||ticket!==revision)return;
       previous=item.options;defaults=item.defaults;opts=structuredClone(previous);stats=item.sources
     }
     if(op==='add')return folders();
     return settings(op)
   }
   body.append(make('h3',sections[section][1][op]));
   if(op==='recent')return recentImages();
   if(op==='shortcuts')body.append(shortcutNote());
   else if(op==='guide')guide();
   else{
     const author=note(L('作者　','Author　'));
     const profile=make('a',L('Curiann · 哔哩哔哩','Curiann on Bilibili'));
     profile.href='https://space.bilibili.com/3747603818745002?spm_id_from=333.1007.0.0';
     profile.target='_blank';
     profile.rel='noopener noreferrer';
     profile.style.color='var(--blue)';
     author.append(profile);
     body.append(make('b','Local Image Library　v1.0.2'),author,
       note('© 2026 Curiann\n'+L('许可证　','License　')+'GNU GPL v3.0 (GPL-3.0-only)'),
       note(L('本机用户数据位置','Local user data')+'\nComfyUI/user/default/Local-Image-Library'))
   }
   foot.append(button(T('关闭'),dismiss))
 }
 relabel();
 return {open:safe(open),relabel,dismiss,closePreview,dispose(){closePreview();revision++;panel.close()}}
}
