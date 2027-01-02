// One bounded, in-memory history of gallery views. Never store image URLs in workflows.
const views=new Map();
let catalog=null;
function entryFor(key,rows){
 if(rows!==catalog){
   catalog=rows;
   // A refresh may have changed metadata, membership or sorting. Keep only
   // the reading position and shuffled IDs until the next visit.
   for(const e of views.values()){
     e.list=e.layout=e.stars=null;
   }
 }
 const entry=views.get(key)||{};
 views.delete(key);views.set(key,entry);
 if(views.size>30)views.delete(views.keys().next().value);
 return entry
}
function shuffle(list){
 for(let i=list.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));
   [list[i],list[j]]=[list[j],list[i]]
 }
}
function ordered(entry,sort,stars,filter,action){
 const reset=action==='sort'||action==='shuffle';
 if(!reset&&entry.list&&entry.stars===stars&&(entry.order||entry.sort===sort))return;
 const list=filter();
 if(action==='shuffle'&&list.length>1){
   const first=entry.list?.[0]||list[0];
   shuffle(list);
   if(list[0].id===first.id)[list[0],list[1]]=[list[1],list[0]];
   entry.order=list.map(r=>r.id)
 }else if(action==='sort')entry.order=null;
 else if(entry.order){
   // Refresh: preserve the relative order of surviving images.
   const byId=new Map(list.map(row=>[row.id,row]));
   list.length=0;
   for(const id of entry.order){
     const row=byId.get(id);
     if(row){list.push(row);byId.delete(id)}
   }
   const extra=Array.from(byId.values());shuffle(extra);
   for(const r of extra)list.push(r);
   entry.order=list.map(r=>r.id)
 }
 if(reset||(!entry.order&&entry.sort!==sort))entry.position=null;
 entry.sort=sort;entry.stars=stars;entry.list=list;entry.layout=null
}

// Compute the whole scroll range from intrinsic image sizes before loading thumbnails.
function plan(list,width,cols,flow,gap,caption,signature){
 const w=(width-gap*(cols-1))/cols;
 const columns=Array.from({length:cols},()=>[]);
 const ends=Array(cols).fill(0),boxes=[];
 const ratio=flow?0:(list.reduce((n,r)=>n+(r.w>r.h),0)>list.length/2?2/3:4/3);
 const vertical=gap<=8?gap:flow?15:20;
 for(let i=0;i<list.length;i++){
   let col=i%cols;
   if(flow){
     col=0;
     for(let c=1;c<cols;c++)if(ends[c]<ends[col])col=c
   }
   const row=list[i];
   const h=Math.max(1,Math.round((w-2)*(ratio||row.h/row.w)))+caption+2;
   const box={index:i,x:col*(w+gap),y:ends[col],w,h};
   boxes.push(box);columns[col].push(box);ends[col]+=h+vertical
 }
 return {signature,boxes,columns,height:Math.max(0,Math.max(...ends)-vertical)}
}
function firstAt(column,y){
 let lo=0,hi=column.length;
 while(lo<hi){
   const mid=(lo+hi)>>1,b=column[mid];
   if(b.y+b.h<=y)lo=mid+1;else hi=mid
 }
 return lo
}

export function createViewport(dlg,grid,createCard,syncCard){
 const header=dlg.querySelector('.pinned');
 const mounted=new Map(),spare=new Map();
 let active,geometry,frame=0,columns,flow,remember=true,disposed=false;
 let inset=0,height=0;
 function position(){
   if(!active||!geometry||!dlg.open)return null;
   const top=dlg.scrollTop;
   if(top<2)return {top:0};
   const y=top-inset;
   let first;
   for(const col of geometry.columns){
     const box=col[firstAt(col,y)];
     if(box&&(!first||Math.abs(box.y-y)<Math.abs(first.y-y)))first=box
   }
   return first?{top,id:active.list[first.index].id,delta:y-first.y,signature:geometry.signature}:{top}
 }
 function rememberPosition(){
   if(!active)return;
   if(!remember)active.position=null;
   else if(dlg.open)active.position=position()
 }
 function paint(){
   frame=0;
   if(!geometry||!dlg.open||disposed)return;
   const y=dlg.scrollTop-inset,margin=Math.max(420,height*.85);
   const low=y-margin,high=y+height+margin;
   const visible=[];
   for(const col of geometry.columns){
     for(let k=firstAt(col,low);k<col.length&&col[k].y<high;k++)visible.push(col[k])
   }
   visible.sort((a,b)=>a.index-b.index);
   const indices=new Set(visible.map(b=>b.index));
   for(const [index,card] of mounted){
     if(indices.has(index))continue;
     mounted.delete(index);card.remove();
     spare.set(card.dataset.id,card);
   }
   const frag=document.createDocumentFragment();
   let cursor=grid.firstElementChild;
   for(const b of visible){
     let card=mounted.get(b.index);
     if(!card){
       const r=active.list[b.index];
       card=spare.get(r.id);
       if(card){spare.delete(r.id);syncCard(card,r)}
       else card=createCard(r);
       mounted.set(b.index,card);
       card.dataset.index=b.index;
       card.setAttribute('aria-posinset',b.index+1);
       card.setAttribute('aria-setsize',active.list.length);
       if(cursor)grid.insertBefore(card,cursor);else frag.append(card)
     }else cursor=card.nextElementSibling;
     if(card._box!==b){
       card._box=b;
       Object.assign(card.style,{left:b.x+'px',top:b.y+'px',width:b.w+'px',height:b.h+'px'})
     }
   }
   if(frag.childNodes.length)grid.append(frag);
   while(spare.size>128)spare.delete(spare.keys().next().value)
 }
 function schedule(){
   if(!frame)frame=requestAnimationFrame(paint);
   rememberPosition()
 }
 function place(saved,forceAnchor=false){
   if(!active||!dlg.open||disposed)return;
   const width=grid.clientWidth;
   if(!width)return;
   const cols=columns;
   const pitch=width/cols;
   grid.classList.toggle('compact',pitch<155);
   grid.classList.toggle('tiny',pitch<90);
   const style=getComputedStyle(grid);
   const gap=parseInt(style.getPropertyValue('--gap'))||16;
   const caption=parseInt(style.getPropertyValue('--caption')||'44');
   const signature=[width,cols,flow,gap,caption].join('/');
   if(active.layout?.signature!==signature){
     active.layout=plan(active.list,width,cols,flow,gap,caption,signature)
   }
   geometry=active.layout;
   inset=grid.offsetTop-header.offsetHeight;
   height=dlg.clientHeight-header.offsetHeight;
   grid.style.height=geometry.height+'px';
   let top=saved?.top||0;
   if(saved?.id&&(forceAnchor||saved.signature!==signature)){
     const idx=active.list.findIndex(r=>r.id===saved.id);
     if(idx>=0)top=geometry.boxes[idx].y+inset+saved.delta
   }
   dlg.scrollTop=Math.max(0,top);
   cancelAnimationFrame(frame);paint();rememberPosition()
 }
 function resize(cols,mode){
   const pos=position();
   columns=cols;flow=mode;place(pos)
 }
 function display(opts){
   rememberPosition();
   const previous=active;
   const entry=entryFor(opts.key,opts.rows);
   const prior=entry.list;
   ordered(entry,opts.sort,opts.stars,opts.filter,opts.action);
   remember=opts.remember;
   if(previous!==entry||prior!==entry.list){
     for(const c of mounted.values())spare.set(c.dataset.id,c);
     mounted.clear();grid.replaceChildren()
   }
   if(opts.fresh)spare.clear();
   const saved=remember?entry.position:null;
   active=entry;columns=opts.columns;flow=opts.flow;
   place(saved||{top:remember?opts.initial:0},prior!==entry.list);
   return entry
 }
 const observer=new ResizeObserver(()=>{
   if(active&&dlg.open)resize(columns,flow)
 });
 observer.observe(dlg);observer.observe(header);
 dlg.addEventListener('scroll',schedule,{passive:true});
 return {display,resize,dispose(){
   disposed=true;observer.disconnect();cancelAnimationFrame(frame);
   dlg.removeEventListener('scroll',schedule);mounted.clear();spare.clear()
 }}
}

