import {api} from '../../scripts/api.js';
import {app} from '../../scripts/app.js';
const platform=navigator.userAgentData?.platform||navigator.platform||'';
export const isMac=/^Mac/i.test(platform);
export function keyHints(text){
 return isMac?text.replaceAll('Ctrl','Command').replaceAll('Alt','Option'):text
}
let english=false;
export function locale(mode){
 const code=mode==='auto'||!mode?(app.ui?.settings?.getSettingValue('Comfy.Locale')||document.documentElement.lang||navigator.language):mode;
 english=!/^zh/i.test(code);
}
export const L=(zh,en)=>english?en:zh;
const labels={
 '类型':'Type','全部':'All','顺序':'Sequence','随机':'Random','图像':'Image','浏览本地图库':'Browse local images',
 '每次点击运行从当前图开始，同一批从第二张起按顺序换图':'Each batch starts with the preview, then advances in order.',
 '每次点击运行从当前图开始，同一批从第二张起随机换图，停在最后使用的图片':'Each batch starts with the preview, then draws randomly. The last image stays visible.',
 '搜索类型':'Search categories','图片文件名':'Filename','未选择':'Not selected','正在读取图库…':'Loading library…',
 '自由':'Free','清除':'Clear','子目录':'Subfolder','搜索':'Search','文件或目录':'File or folder','搜索文件名、类型或子目录':'Search names, categories or folders',
 '图片排序':'Sort images','随机排序':'Shuffled','文件名 ↑':'Name ↑','文件名 ↓':'Name ↓','最近修改':'Modified','最近创建':'Created',
 '文件大小':'File size','分辨率':'Resolution','将当前筛选结果重新打乱':'Reshuffle current results','⚄　随机排序':'⚄ Shuffle',
 '大小':'Size','瀑布流':'Masonry','刷新':'Refresh','关闭':'Close','更多分类':'More categories',
 '正在扫描图片目录…':'Scanning…','加载更多':'Load more','返回图库　×':'Back to gallery ×','使用此图片 → ComfyUI':'Use image → ComfyUI',
 '打开文件所在位置':'Show in folder','♥　已收藏':'♥ Saved','♡　收藏':'♡ Favorite','收藏':'Favorites','全部子目录':'All subfolders',
 '已复制':'Copied','浏览器未授予剪贴板权限':'Clipboard access denied','使用此图片':'Use image','查看原图':'View image',
 '取消收藏':'Unfavorite','复制完整路径':'Copy path','复制文件名':'Copy filename','复制图片':'Copy image',
 '图片复制失败，请检查剪贴板权限':'Check clipboard permissions','使用':'Use','至少需要两张图片才能打乱顺序':'At least two images are needed',
 '无法预览，请刷新图库':'Cannot preview. Refresh the library.','♥ 已收藏':'♥ Saved','已取消收藏':'Removed from favorites',
 '操作失败，请刷新图库':'Operation failed. Refresh the library.','读取失败，请检查本地图库目录和 ComfyUI 日志':'Cannot read library. Check the folder and ComfyUI log.',
 '未分类':'Uncategorized'
};
export const T=x=>english?(labels[x]||x):x;
const originals=new WeakMap();
export function translate(root){
 // Only static UI elements are registered. Never translate user filenames or real labels.
 if(!originals.has(root)){
   const items=[];
   for(const el of root.querySelectorAll('*:not(style)')){
     for(const n of el.childNodes)if(n.nodeType===3&&Object.hasOwn(labels,n.data))items.push([n,n.data]);
     for(const key of ['aria-label','placeholder','title']){
       const text=el.getAttribute(key);if(text&&Object.hasOwn(labels,text))items.push([el,text,key])
     }
   }
   originals.set(root,items)
 }
 for(const [el,text,key] of originals.get(root)){
   if(key)el.setAttribute(key,T(text));else el.data=T(text)
 }
}
export async function post(op,params={}){
 const res=await api.fetchApi('/lil/manage',{method:'POST',headers:{'Content-Type':'application/json','X-LIL':'1'},body:JSON.stringify({op,...params})});
 const d=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(d.error||L('请通过本机地址访问，并确认已经重启 ComfyUI','Use localhost and restart ComfyUI after upgrading'));
 return d;
}
export function progress(el){
 let busy=false;
 const timer=setInterval(async()=>{
  if(busy)return;
  busy=true;
  try{
   const v=await post('progress');
   if(!v.active||!el.isConnected)return;
   const cancel=document.createElement('button');
   cancel.textContent=L('取消扫描','Cancel scan');cancel.onclick=()=>post('cancel');
   el.replaceChildren(L('正在扫描 ','Scanning ')+v.files+'　',cancel)
  }catch{}finally{busy=false}
 },650);
 return ()=>clearInterval(timer)
}
