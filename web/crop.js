// Selection coordinates are whole pixels on the oriented source.
// Only the workflow boundary uses fractions, including for older workflows.
import {L} from './ui.js';

const shapes=['1:1','2:3','3:2','3:4','4:3','9:16','16:9','21:9','1:2','2:1'];
const limit=(n,a,b)=>Math.min(b,Math.max(a,n));
const pixels=n=>n+'px';
const clampPixel=(n,end)=>limit(Math.round(n),0,end);
const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]};
const cssBox=(el,left,top,width,height)=>{
  Object.assign(el.style,{left:pixels(left),top:pixels(top),width:pixels(width),height:pixels(height)});
};

export function readFrame(value,w,h){
  const all=[0,0,w,h];
  if(!Array.isArray(value)||value.length!==4||!value.every(Number.isFinite))return all;
  const [l,t,r,b]=value.map((v,i)=>clampPixel(v*all[2+i%2],all[2+i%2]));
  return r>l&&b>t?[l,t,r,b]:all
}

function shift(rect,dx,dy,w,h){
  const [l,t,r,b]=rect;
  dx=limit(Math.round(dx),-l,w-r);
  dy=limit(Math.round(dy),-t,h-b);
  return [l+dx,t+dy,r+dx,b+dy]
}

// Signed handles describe which side moves. A stationary axis grows around its midpoint.
function resize(start,point,sides,center,aspect,size){
  const anchors=[],extent=[],capacity=[],weights=[];
  for(let axis=0;axis<2;axis++){
    const near=start[axis],far=start[axis+2],sign=sides[axis];
    const middle=center||!sign;
    const pivot=middle?(near+far)/2:sign===1?near:far;
    anchors.push(pivot);
    weights.push(middle ? 0.5 : sign===1 ? 0 : 1);
    capacity.push(middle?2*Math.min(pivot,size[axis]-pivot):sign===1?size[axis]-pivot:pivot);
    extent.push(sign?(point[axis]-pivot)*sign*(middle?2:1):far-near)
  }
  if(aspect){
    const desired=!sides[0]?extent[1]*aspect:!sides[1]?extent[0]:Math.max(extent[0],extent[1]*aspect);
    extent[0]=Math.min(Math.max(1,aspect,desired),capacity[0],capacity[1]*aspect);
    extent[1]=extent[0]/aspect
  }
  const result=[];
  for(let axis=0;axis<2;axis++){
    const length=Math.max(1,Math.round(Math.min(extent[axis],capacity[axis])));
    const pos=limit(Math.round(anchors[axis]-length*weights[axis]),0,size[axis]-length);
    result[axis]=pos;result[axis+2]=pos+length
  }
  return result
}

// Resolve both preset names and saved custom ratios without changing the workflow format.
function parseRatio(value){
  if(typeof value!=='string'||value.length>48)return null;
  const parts=value.normalize('NFKC').trim().split(/\s*[:xX×/]\s*/);
  if(parts.length===1)parts.push('1');
  if(parts.length!==2||parts.some(n=>! /^(?:\d+\.?\d*|\.\d+)$/.test(n)))return null;
  const [a,b]=parts.map(Number);
  if(!(a>0&&b>0&&Number.isFinite(a/b)))return null;
  return {label:parts.join(':'),scale:a/b}
}

export const cropStyles=`
.frame-layer { position:absolute; z-index:3; overflow:hidden; cursor:crosshair; touch-action:none; user-select:none }
.frame-window {
  position:absolute; outline:1px solid #fffd; outline-offset:-1px; cursor:move;
  box-shadow:0 0 0 100000px rgba(0,0,0,.59);
  background-image:linear-gradient(to right,transparent calc(100% - 1px),#fff7 0),
                   linear-gradient(to bottom,transparent calc(100% - 1px),#fff7 0);
  background-size:33.33333% 33.33333%;
}
.frame-window::after {
  content:'⊕'; position:absolute; inset:50% auto auto 50%; transform:translate(-50%,-50%);
  color:white; font:20px/1 sans-serif; text-shadow:0 0 2px #000; mix-blend-mode:difference
}
.frame-window i {
  position:absolute; width:min(24%,22px); height:min(24%,22px); border:0 solid white;
  box-sizing:border-box; pointer-events:none
}
.frame-window i:nth-child(3n+1){left:0;border-left-width:3px}
.frame-window i:nth-child(3n){right:0;border-right-width:3px}
.frame-window i:nth-child(3n+2){left:50%;transform:translateX(-50%)}
.frame-window i:nth-child(-n+3){top:0;border-top-width:3px}
.frame-window i:nth-child(n+7){bottom:0;border-bottom-width:3px}
.frame-window i:nth-child(n+4):nth-child(-n+6){top:50%;transform:translateY(-50%)}
.frame-tools { position:absolute; z-index:4; left:2px; top:10px; width:40px; max-height:calc(100% - 12px); overflow:auto; scrollbar-width:thin }
.frame-tools button { display:block; padding:2px; font-size:12px; min-height:0; background:transparent; color:#bec4cd; border:0 }
.frame-tools .frame-reset { color:#ff6969; border-bottom:1px solid #fff2; margin-bottom:4px }
.frame-tools [aria-pressed=true] { color:#77e9b0; font-weight:bold }
 .frame-tools button:hover { text-decoration:underline }
.frame-tools .ratio-custom { font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
dialog.ratio-dialog {
  box-sizing:border-box; width:min(308px,92vw); margin:auto; padding:19px; border:1px solid #d7dfeb;
  background:white; color:#233450; border-radius:12px; box-shadow:0 12px 45px #13284833;
  text-align:left; font:14px/1.5 "Microsoft YaHei UI",sans-serif; color-scheme:light
}
dialog.ratio-dialog::backdrop {background:#18273b54}
.ratio-dialog strong {font-size:16px}
.ratio-dialog .ratio-fields {display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;margin:12px 0 6px}
.ratio-dialog .ratio-fields b {font:600 17px/1 sans-serif}
.ratio-dialog .ratio-fields input {text-align:center;min-width:0;margin:0;font:inherit;width:100%;box-sizing:border-box;background:#fff;color:#233450;
  padding:8px 10px;border-radius:6px;border:1px solid #bac9dd;user-select:text}
.ratio-dialog output {display:block;font-size:12px;color:#697995}
.ratio-dialog output.invalid {color:#b72d34}
.ratio-dialog footer {display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.ratio-dialog footer button {display:block;font:inherit;width:auto;background:#fff;border:1px solid #d7dfeb;
  color:#233450;padding:6px 16px;border-radius:6px;cursor:pointer}
.ratio-dialog footer button:last-child {color:white;background:#354f7c;border-color:#354f7c}
`;

let editingSession;
export function cropInProgress(){return Boolean(editingSession)}
export function attachCrop({root,box,state,selected,layout,setDimensions,commit,inViewer=false}){
  let image,frame,ratio,drag;
  const layer=document.createElement('div'),windowEl=document.createElement('div'),tools=document.createElement('div');
  layer.className='frame-layer';windowEl.className='frame-window';tools.className='frame-tools';
  for(let i=0;i<9;i++)windowEl.append(document.createElement('i'));
  layer.append(windowEl);
  const button=(label,fn)=>{
    const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;tools.append(b);
    return b
  };
  const reset=button('',()=>save(null));reset.className='frame-reset';
  const free=button('',()=>choose('自由'));free.dataset.ratio='自由';
  for(const shape of shapes)button(shape,()=>choose(shape)).dataset.ratio=shape;
  const size=()=>[image.naturalWidth,image.naturalHeight];
  const custom=button('',openRatio);
  free.after(custom);
  custom.className='ratio-custom';
  custom.setAttribute('aria-haspopup','dialog');
  let popup;
  function aspect(){return parseRatio(ratio)?.scale||0}
  function dismiss(){
    popup?.close();popup?.remove();popup=null
  }
  function openRatio(){
    if(popup||!frame)return;
    const dialog=popup=document.createElement('dialog');
    dialog.className='ratio-dialog';
    dialog.innerHTML='<strong></strong><div class="ratio-fields"><input inputmode="decimal" autocomplete="off"><b aria-hidden="true">:</b><input inputmode="decimal" autocomplete="off"></div><output aria-live="polite"></output><footer><button type="button"></button><button type="button"></button></footer>';
    const title=L('自定义比例','Custom ratio');
    dialog.setAttribute('aria-label',title);
    dialog.querySelector('strong').textContent=title;
    const fields=Array.from(dialog.querySelectorAll('input')),note=dialog.querySelector('output');
    const values=aspect()?ratio.split(':'):['',''];
    const hint=()=>{note.className='';note.textContent=L('宽 : 高　按 Tab 切换，Enter 应用','Width : height · Tab to switch, Enter to apply')};
    hint();
    fields.forEach((field,i)=>{
      const label=i?L('高','Height'):L('宽','Width');
      field.setAttribute('aria-label',label);
      field.placeholder=label;
      field.value=values[i];
      field.oninput=hint;
      field.onfocus=()=>field.select();
    });
    // Outside the shadow root the host can look like a canvas paste target.
    // Keep native single-field editing, but consume paired dimensions here.
    function isolatePaste(e){
      if(!dialog.open||!dialog.isConnected)return;
      if(e.type!=='paste'){
        if((e.ctrlKey||e.metaKey)&&(e.code==='KeyV'||e.key.toLowerCase()==='v')||
           (e.shiftKey&&e.key==='Insert'))e.stopImmediatePropagation();
        return
      }
      e.stopImmediatePropagation();
      const field=e.composedPath()[0];
      const text=e.clipboardData?.getData('text/plain')||'';
      if(!fields.includes(field)||!text){e.preventDefault();return}
      if(!/[:：xX×/]/.test(text))return;
      const pair=parseRatio(text);
      if(!pair)return;
      e.preventDefault();
      const parts=pair.label.split(':');
      fields.forEach((f,j)=>f.value=parts[j]);
      hint();field.select()
    }
    const guard=new AbortController();
    dialog.addEventListener('close',()=>guard.abort(),{once:true});
    for(const type of ['keydown','keyup','paste'])
      window.addEventListener(type,isolatePaste,{capture:true,signal:guard.signal});
    const [back,apply]=dialog.querySelectorAll('button');
    back.textContent=L('取消','Cancel');back.onclick=dismiss;
    apply.textContent=L('应用','Apply');
    apply.onclick=()=>{
      const [width,height]=fields.map(f=>f.value.trim());
      const parsed=parseRatio(width+':'+(height||'1'));
      const [w,h]=size();
      if(!parsed||parsed.scale> w||parsed.scale<1/h){
        note.className='invalid';
        note.textContent=L('请输入正数比例，裁剪宽高至少为 1 像素。','Enter a positive ratio that fits at least one pixel.');
        const bad=fields.find(f=>!parseRatio(f.value))||fields[0];
        bad.focus();bad.select();return
      }
      dismiss();choose(parsed.label)
    };
    dialog.oncancel=e=>{e.preventDefault();dismiss()};
    dialog.onkeydown=e=>{
      e.stopPropagation();
      if(e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();dismiss()}
      if(e.key==='Tab'&&fields.includes(e.target)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        e.preventDefault();
        const next=fields[e.target===fields[0]?1:0];
        next.focus();next.select();return
      }
      if(e.key==='Enter'&&fields.includes(e.target)){e.preventDefault();if(!e.repeat)apply.click()}
    };
    dialog.ondblclick=e=>e.stopPropagation();
    root.append(dialog);dialog.showModal();fields[0].focus();fields[0].select()
  }
  function choose(next){
    ratio=next;
    const scale=aspect();
    if(scale){
      // Start each preset from the full source, even when reselecting a ratio.
      const [w,h]=size();
      const width=Math.max(1,Math.round(Math.min(w,h*scale)));
      const height=Math.max(1,Math.round(Math.min(h,w/scale)));
      const x=Math.floor((w-width)/2),y=Math.floor((h-height)/2);
      frame=[x,y,x+width,y+height]
    }
    paint()
  }
  function paint(){
    if(!frame)return;
    const [w,h]=size(),[l,t,r,b]=frame;
    cssBox(windowEl,l/w*parseFloat(layer.style.width),t/h*parseFloat(layer.style.height),(r-l)/w*parseFloat(layer.style.width),(b-t)/h*parseFloat(layer.style.height));
    setDimensions(r-l,b-t);
    const customActive=!!aspect()&&!shapes.includes(ratio);
    custom.textContent=L('自定义','Edit');
    custom.title=L('自定义比例','Custom ratio')+(customActive?' · '+ratio:'');
    custom.setAttribute('aria-pressed',String(customActive));
    for(const btn of tools.children)if(btn.dataset.ratio)btn.setAttribute('aria-pressed',String(btn.dataset.ratio===ratio))
  }
  function position(){
    if(!frame)return;
    const host=box.getBoundingClientRect(),pic=image.getBoundingClientRect();
    if(!host.width||!host.height)return;
    if(inViewer){
      cssBox(layer,pic.left-host.left,pic.top-host.top,pic.width,pic.height)
    }else{
      // Both elements share the same local coordinate system, including canvas zoom.
      for(const name of ['left','top','width','height'])layer.style[name]=image.style[name];
    }
    let dock=box;
    if(inViewer){
      if(pic.left-host.left<83||host.height<365)dock=root.querySelector('aside')
    }else{
      // A 52px toolbar plus 4px clearance on either side, in node-local pixels.
      const bottomGap=box.clientHeight-parseFloat(image.style.top)-parseFloat(image.style.height);
      if(bottomGap<60)dock=root
    }
    if(tools.parentNode!==dock)dock.append(tools);
    paint()
  }
  function stop(){
    dismiss();
    if(editingSession===api)editingSession=null;
    frame=drag=null;
    root.classList.remove('editing-frame');layer.remove();tools.remove()
  }
  function cancel(){if(frame){stop();layout()}}
  function save(rect){
    if(!image||!selected())return;
    const model=state(),id=selected();
    model.crops??={};model.ratios??={};
    if(rect){
      const dims=size();
      model.crops[id]=rect.map((n,i)=>n/dims[i%2]);
      model.ratios[id]=ratio
    }else{
      delete model.crops[id];delete model.ratios[id]
    }
    stop();commit();layout()
  }
  function confirm(){if(frame)save(frame)}
  function toggle(event){
    if(!image||event.button!==0||event.target.closest('button,.frame-tools'))return;
    event.preventDefault();event.stopPropagation();
    if(frame){confirm();return}
    editingSession?.cancel();editingSession=api;
    reset.textContent=L('清除','Clear');free.textContent=L('自由','Free');
    const id=selected(),model=state();
    frame=readFrame(model.crops?.[id],...size());
    ratio=parseRatio(model.ratios?.[id])?model.ratios[id]:'自由';
    root.classList.add('editing-frame');box.append(layer);layout()
  }
  function point(e){
    const b=layer.getBoundingClientRect(),[w,h]=size();
    return [(e.clientX-b.left)*w/b.width,(e.clientY-b.top)*h/b.height]
  }
  function hit(e){
    const b=windowEl.getBoundingClientRect();
    const edge=(p,min,max)=>{
      const d=Math.min(11,(max-min)/3);
      return p<min-d||p>max+d?null:p<=min+d?-1:p>=max-d?1:0
    };
    const x=edge(e.clientX,b.left,b.right),y=edge(e.clientY,b.top,b.bottom);
    if(x===null||y===null)return {cursor:'crosshair',draw:true};
    return {sides:[x,y],cursor:x&&y?(x===y?'nwse-resize':'nesw-resize'):x?'ew-resize':y?'ns-resize':'move'}
  }
  layer.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    e.preventDefault();e.stopPropagation();
    layer.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,from:point(e),start:frame,...hit(e)}
  };
  layer.onpointermove=e=>{
    if(!frame)return;
    if(!drag){layer.style.cursor=windowEl.style.cursor=hit(e).cursor;return}
    if(e.pointerId!==drag.id)return;
    const p=point(e),{from,start,sides,draw,cursor}=drag;
    const delta=p.map((n,i)=>n-from[i]);
    if(cursor==='move')frame=shift(start,...delta,...size());
    else if(draw){
      const origin=from.map((n,i)=>clampPixel(n,size()[i]));
      frame=resize([...origin,...origin],p,delta.map(n=>n<0?-1:1),e.altKey,aspect(),size())
    }else{
      const target=delta.map((n,i)=>n+start[i+(sides[i]>0?2:0)]);
      frame=resize(start,target,sides,e.altKey,aspect(),size())
    }
    paint()
  };
  layer.onlostpointercapture=layer.onpointerup=layer.onpointercancel=()=>{drag=null};
  function key(e){
    if(popup)return true;
    if(!frame||e.metaKey||e.ctrlKey||e.isComposing)return false;
    const delta=directions[e.key];
    if(!delta&&!['Escape','Enter'].includes(e.key))return false;
    e.preventDefault();e.stopImmediatePropagation();
    if(delta){
      const step=e.shiftKey?10:1;
      frame=shift(frame,delta[0]*step,delta[1]*step,...size());paint()
    }else if(!e.repeat){if(e.key==='Escape')cancel();else confirm()}
    return true
  }
  box.addEventListener('dblclick',toggle);
  const api={
    get editing(){return !!frame},key,position,cancel,confirmForQueue:confirm,
    clear:()=>save(null),setSource(next){stop();image=next;if(image)layout()},
    dispose(){stop();image=null;box.removeEventListener('dblclick',toggle)}
  };
  return api
}

