import {L} from './ui.js';

const DEFAULT='#dce3ee';
const base=['#ef4444','#f97316','#eab308','#84cc16','#16a34a','#0d9488','#0ea5e9','#2563eb','#8b5cf6','#db2777'];
const gray=['#ffffff','#f1f5f9','#e2e8f0','#cbd5e1','#94a3b8','#64748b','#475569','#334155','#1e293b','#000000'];
const clamp=(x,max=1)=>Math.max(0,Math.min(x,max));
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hex=channels=>'#'+channels.map(c=>Math.round(clamp(c,255)).toString(16).padStart(2,'0')).join('');
const mix=(color,amount)=>hex(rgb(color).map(c=>c+(amount>0?255-c:c)*amount));
function hsv(color,priorHue){
 const [r,g,b]=rgb(color),hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
 const h=d===0?priorHue:60*((6+(hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d))%6);
 return [h,hi?d/hi:0,hi/255]
}
function fromHSV(h,s,v){
 return hex([5,3,1].map(n=>{
   const k=(n+h/60)%6;
   return 255*v*(1-s*clamp(Math.min(k,4-k)))
 }))
}

export function editColor(root,trigger,index,original,preview,finish){
 const dlg=document.createElement('dialog');
 dlg.id='lil-palette';dlg.setAttribute('aria-labelledby','color-title');
 dlg.innerHTML=`
 <div class="color-title"><strong id="color-title">${L('分类边框颜色','Category border')} · [${index}]</strong>
 <button class="x" aria-label="${L('取消','Cancel')}">×</button></div>
 <div class="color-modes"><button id="standard">${L('标准色','Standard')}</button><button id="custom">${L('自定义','Custom')}</button></div>
 <div class="color-body">
 <div id="presets">
   <div class="swatches"></div>
   <label class="lighten">${L('调浅','Lighten')}<input id="tint" type="range" min="0" max="100" value="0"><output>0%</output></label>
 </div>
 <div id="advanced" hidden>
   <div id="sv" tabindex="0" aria-label="${L('左右调整饱和度，上下调整明度','Left/right: saturation, up/down: brightness')}"><i></i></div>
   <input id="hue" type="range" min="0" max="359" step="1" aria-label="${L('色相','Hue')}">
   <div class="channels">${['R','G','B'].map(c=>'<label>'+c+'<input type="number" min="0" max="255" step="1"></label>').join('')}</div>
 </div>
 </div>
 <div class="color-sample">
   <span class="old"></span><span aria-hidden="true">→</span><span class="new"></span>
   <label>HEX<input id="hex" spellcheck="false" maxlength="7" autocomplete="off"></label>
 </div>
 <div class="color-actions"><button class="reset">${L('恢复默认','Default')}</button><button class="cancel">${L('取消','Cancel')}</button><button class="primary">${L('确认','Confirm')}</button></div>`;
 root.append(dlg);
 const q=s=>dlg.querySelector(s),tint=q('#tint'),hue=q('#hue'),sv=q('#sv'),field=q('#hex');
 const channels=[...dlg.querySelectorAll('.channels input')];
 const first=original||DEFAULT;
 let draft=original,source=first,[h,s,v]=hsv(first,0);
 q('.old').style.background=first;q('.old').title=L('原色 ','Original ')+first;
 function close(save){
   if(!dlg.open)return;
   dlg.close();dlg.remove();finish(save,draft);
   if(trigger.isConnected)trigger.focus({preventScroll:true})
 }
 const cancel=()=>close(false);
 for(const btn of dlg.querySelectorAll('.cancel,.x'))btn.onclick=cancel;
 dlg.oncancel=e=>{e.preventDefault();cancel()};
 dlg.onpointerdown=e=>{
   if(e.target!==dlg)return;
   const b=dlg.getBoundingClientRect();
   if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)cancel()
 };
 dlg.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();q('.primary').click()}
 });
 q('.primary').onclick=()=>close(true);
 q('.reset').onclick=()=>set(null);
 function switchMode(custom){
   q('#advanced').hidden=!custom;q('#presets').hidden=custom;
   q('#standard').setAttribute('aria-pressed',!custom);q('#custom').setAttribute('aria-pressed',custom)
 }
 q('#standard').onclick=()=>switchMode(false);q('#custom').onclick=()=>switchMode(true);
 for(const color of [...gray,...[.72,.4,0,-.32].flatMap(t=>base.map(c=>mix(c,t)))]){
   const b=document.createElement('button');
   b.title=color.toUpperCase();b.setAttribute('aria-label',b.title);
   b.dataset.value=color;b.style.background=color;
   b.onclick=()=>set(color);q('.swatches').append(b)
 }
 function valid(ok){
   q('.primary').disabled=!ok;
   field.setAttribute('aria-invalid',!ok)
 }
 function paint(active=null){
   const color=draft||DEFAULT;
   valid(true);
   q('.new').style.background=color;q('.new').title=L('预览 ','Preview ')+color;
   if(active!==field)field.value=color.toUpperCase();
   rgb(color).forEach((n,i)=>{if(active!==channels[i])channels[i].value=n});
   sv.style.backgroundColor='hsl('+h+' 100% 50%)';
   q('#sv i').style.left=s*100+'%';q('#sv i').style.top=(1-v)*100+'%';hue.value=Math.round(h);
   q('output').textContent=tint.value+'%';
   for(const b of q('.swatches').children)b.setAttribute('aria-pressed',b.dataset.value===source);
   preview(draft)
 }
 function set(value,active=null){
   draft=value;source=value||DEFAULT;tint.value=0;
   [h,s,v]=hsv(source,h);paint(active)
 }
 function custom(){
   draft=source=fromHSV(h,s,v);tint.value=0;paint()
 }
 tint.oninput=()=>{
   draft=mix(source,+tint.value/100);[h,s,v]=hsv(draft,h);paint()
 };
 hue.oninput=()=>{h=+hue.value;custom()};
 function pointer(e){
   const b=sv.getBoundingClientRect();
   s=clamp((e.clientX-b.left)/b.width);v=1-clamp((e.clientY-b.top)/b.height);custom()
 }
 sv.onpointerdown=e=>{if(e.button===0){sv.setPointerCapture(e.pointerId);pointer(e)}};
 sv.onpointermove=e=>{if(sv.hasPointerCapture(e.pointerId))pointer(e)};
 sv.onkeydown=e=>{
   if(!e.key.startsWith('Arrow'))return;
   e.preventDefault();
   s=clamp(s+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)*.01);
   v=clamp(v+(e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0)*.01);custom()
 };
 field.oninput=()=>{
   const value=field.value.trim().replace(/^#/,'');
   if(!/^[\da-f]{6}$/i.test(value))return valid(false);
   set('#'+value.toLowerCase(),field)
 };
 for(const c of channels)c.oninput=()=>{
   if(channels.some(x=>x.value===''||!x.validity.valid)){q('.primary').disabled=true;return}
   set(hex(channels.map(x=>+x.value)),c)
 };
 if(window.EyeDropper){
   const sample=document.createElement('button');
   sample.title=L('吸取屏幕颜色','Pick a screen color');sample.setAttribute('aria-label',sample.title);
   sample.className='sample';
   sample.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m13 7 4-4a2.8 2.8 0 1 1 4 4l-4 4M10 6l8 8M12 8 4 16l-1 5 5-1 8-8"/></svg>';
   sample.onclick=async()=>{
     try{const color=await new EyeDropper().open();if(dlg.open)set(color.sRGBHex)}
     catch(e){if(e.name!=='AbortError')sample.disabled=true}
   };
   q('.color-sample').append(sample)
 }
 function position(){
   const b=trigger.getBoundingClientRect(),w=dlg.offsetWidth,h=dlg.offsetHeight;
   const left=b.right+14+w<=innerWidth-10?b.right+14:b.right-w;
   dlg.style.left=Math.max(8,Math.min(innerWidth-w-8,left))+'px';
   dlg.style.top=Math.max(8,Math.min(innerHeight-h-10,b.bottom+8))+'px'
 }
 switchMode(false);paint();dlg.showModal();position();
 const observer=new ResizeObserver(position);observer.observe(dlg);
 const cleanup=()=>{observer.disconnect();window.removeEventListener('resize',position)};
 window.addEventListener('resize',position);dlg.addEventListener('close',cleanup,{once:true});
 return {cancel}
}
