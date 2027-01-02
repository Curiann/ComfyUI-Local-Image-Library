"""Image indexing and preview cache. Generated data stays under the user profile."""
from unicodedata import normalize
from stat import S_ISREG as is_regular
import stat, hashlib, json, os, random, re, sqlite3, threading, time
from pathlib import Path
from contextlib import closing
from PIL import Image, ImageOps
from functools import lru_cache

from .preferences import config_stamp, BASE, HOME, CONFIG, CACHE, FAV, config, store, load, lock
progress = {'active':False,'files':0}
cancel = threading.Event()
scan_lock=threading.RLock()
sources={}
EXT = {'.jpg','.jpeg','.png','.webp','.bmp','.gif','.tif','.tiff','.avif'}

thumbs = threading.BoundedSemaphore(3)
snapshot = None
stamp = None
serial = 0
sequence = {}

def key(s):
    return hashlib.sha256(s.encode()).hexdigest()[:32]

def version(p,info=None):
    s = info if info is not None else p.stat()
    return f'{s.st_mtime_ns}-{s.st_size}'

def natural(s):
    def number(t):
        digits=t.lstrip('0') or '0'
        return len(digits),digits
    return [number(t) if i%2 else t.casefold() for i,t in enumerate(re.split(r'([0-9]+)',s))]

def db():
    CACHE.mkdir(exist_ok=True)
    con = sqlite3.connect(CACHE/'index.db',timeout=10)
    con.execute('CREATE TABLE IF NOT EXISTS sizes(id TEXT PRIMARY KEY, v TEXT, w INTEGER, h INTEGER)')
    # Keep the original four-column table compatible with older plugin versions.
    con.execute('CREATE TABLE IF NOT EXISTS last_seen(id TEXT PRIMARY KEY, day INTEGER NOT NULL)')
    return con

def linked(p):
    return p.is_symlink() or p.is_junction() if hasattr(p,'is_junction') else p.is_symlink()

def scan(force=False):
    global progress
    if not force and snapshot is not None and stamp is not None and stamp==config_stamp(): return snapshot
    with scan_lock:
        cancel.clear()
        progress={'active':True,'files':0}
        try:return _scan(force)
        finally:progress['active']=False

def _scan(force=False):
    global snapshot, stamp, serial, sources
    with lock:
        token = config_stamp()
        if not force and snapshot is not None and stamp is not None and stamp == token:
            return snapshot
        opt = config()
        disabled = set(opt.get('disabled',[]))
        rows, cats, errors = {}, {}, []
        stats={}
        def category(name):
            if not opt['merge']: name+=f" · {root.name} [{number}]"
            label=cats.setdefault(name.casefold(),name)
            if label not in seen_labels:
                seen_labels.add(label)
                stat['labels'].append(label)
            return label
        with closing(db()) as con:
            day=int(time.time()//86400)
            sizes = {i:(v,w,h,seen) for i,v,w,h,seen in con.execute('SELECT id,v,w,h,COALESCE(day,0) FROM sizes LEFT JOIN last_seen USING(id)')}
            changes, touched = [], []
            for number,source in enumerate(opt.get('roots',[]),1):
                seen_labels=set()
                root = Path(source['path'])
                disabled=set(opt['disabled'])|set(source.get('hidden',[]))
                source_id=key(os.path.normcase(str(root)))
                stat=stats[str(root)]=dict(id=source_id,labels=[],categories=[],count=0,online=root.is_dir() and root.resolve()==root)
                if not stat['online']:
                    if source['enabled']:errors.append(str(root)+' · Offline / 离线')
                    continue
                if not root.is_dir():
                    errors.append(str(root)+' 离线或不存在')
                    continue
                for folder, dirs, files in os.walk(root,onerror=lambda e:errors.append(str(e))):
                    if cancel.is_set():raise ValueError('扫描已取消 / Scan cancelled')
                    d = Path(folder)
                    rel = d.relative_to(root).parts
                    dirs[:] = sorted([n for n in dirs if not linked(d/n) and not n.startswith('.') and
                        not (d/n).is_relative_to(BASE) and not (d/n).is_relative_to(HOME) and not n.startswith('$') and n!='System Volume Information'],key=natural)
                    if not rel:
                        stat['categories']=list(dirs)
                        if any(Path(f).suffix.lower() in EXT for f in files) and '未分类' not in dirs:
                            stat['categories'].append('未分类')
                        if not source['enabled']: break
                        for n in dirs:
                            if n not in disabled:category(n)
                    if rel and not opt.get('recursive',True): dirs.clear()
                    name = rel[0] if rel else '未分类'
                    if name in disabled:
                        # Loose root files share a synthetic category. Keep descending.
                        if rel: dirs.clear()
                        continue
                    for f in files:
                        if cancel.is_set():raise ValueError('扫描已取消 / Scan cancelled')
                        p = d/f
                        if p.suffix.lower() not in EXT or linked(p): continue
                        progress['files']+=1
                        i = key(os.path.normcase(str(p)))
                        if i in rows: continue
                        try:
                            s=p.stat()
                            if not is_regular(s.st_mode):continue
                            v=version(p,s)
                            old=sizes.get(i)
                            if old and old[0]==v:
                                w,h=old[1:3]
                                if old[3]!=day:touched.append((i,day))
                            else:
                                with Image.open(p) as im:
                                    w,h=im.size
                                    if im.getexif().get(274) in (5,6,7,8): w,h=h,w
                                changes.append((i,v,w,h))
                                touched.append((i,day))
                        except (OSError, ValueError, SyntaxError, EOFError, OverflowError, Image.DecompressionBombError):
                            errors.append('无法读取 '+str(p))
                            continue
                        cat=category(name)
                        stat['count']+=1
                        rows[i]=dict(id=i,source=source_id,cat=cat,name=f,path=str(p),sub='/'.join(rel[1:]),w=w,h=h,
                                     size=s.st_size,mtime=s.st_mtime,ctime=getattr(s,'st_birthtime',s.st_ctime if os.name=='nt' else s.st_mtime),v=v)
            con.executemany('INSERT OR REPLACE INTO sizes VALUES (?,?,?,?)',changes)
            con.executemany('INSERT OR REPLACE INTO last_seen VALUES (?,?)',touched)
            if not errors and all(r['enabled'] for r in opt['roots']):
                # Sizes are hints. Never prune on partial, cancelled or offline scans.
                con.execute('DELETE FROM last_seen WHERE day < ?', (day-30,))
                con.execute('DELETE FROM sizes WHERE id NOT IN (SELECT id FROM last_seen)')
            con.commit()
        for rank,r in enumerate(sorted(rows.values(), key=lambda r:(natural(r['name']),r['path'].lower()))):
            r['rank']=rank
        sources=stats
        serial += 1
        snapshot=(rows,list(cats.values()),errors,opt)
        stamp=token
        return snapshot

def lookup(i):
    rows,_,_,opt=scan()
    r=rows.get(i)
    if not r: raise ValueError('图片未找到，请刷新图库并重新选择')
    p=Path(r['path'])
    if not p.is_file() or p.resolve()!=p or linked(p):
        raise ValueError('图片已移动或硬盘离线，请检查目录')
    return r,p,opt

def prompt(p,opt):
    return prompt_info(p,opt.get('prompt',0),opt.get('promptSeparator',''))[0]

def prompt_info(p,mode,separator=''):
    """Resolve both the node output and the source shown in settings."""
    if mode==4:return '', 'off'
    if mode==2:return p.stem, 'name'
    if mode in (0,3):
        txt=p.with_suffix('.txt')
        if txt.is_file() and not linked(txt) and txt.stat().st_size<=1048576:
            return txt.read_text('utf-8-sig',errors='replace').strip(), 'txt'
        if mode==3:return '', 'missing'
    if not isinstance(separator,str):raise ValueError('Invalid prompt separator')
    if not separator:return '', 'emptySeparator'
    _,found,tail=p.stem.partition(separator)
    return tail.strip(), 'custom' if found else 'notFound'

def favorites(i=None,on=False):
    if i:lookup(i)
    with lock:
        ids=set(load(FAV,[]))
        if i:
            (ids.add if on else ids.discard)(i)
            store(FAV,sorted(ids))
        return sorted(ids)

def matching(state,rows,favs):
    cats=set(state.get('cats') or ([state['cat']] if state.get('cat') else []))
    sub=state.get('sub','')
    q=normalize('NFC',state.get('q','').strip()).lower()
    omitted=set(state.get('omit',[]))
    found=[r for r in rows.values() if r['source'] not in omitted and (not cats or r['cat'] in cats) and
        (not state.get('fav') or r['id'] in favs) and
        (not sub or r['sub'].split('/')[0]==sub) and
        (not q or q in normalize('NFC',r['name']+' '+r['sub']+' '+r['cat']).lower())]
    k=state.get('sort','name')
    found.sort(key=lambda r:r['rank'])
    if k in ('size','mtime','ctime','area'):
        found.sort(key=lambda r:r['w']*r['h'] if k=='area' else r[k],reverse=True)
    elif k=='desc': found.reverse()
    return [r['id'] for r in found]

def choose(state,uid):
    mode=state.get('mode',0)
    ids=state.get('ids',[])
    if mode==3:
        rows=scan()[0]
        pool=matching(state,rows,set(favorites()))
        if not pool: raise ValueError('当前筛选范围没有图片')
        with lock:
            k=(state.get('instance'),uid)
            prev=sequence.get(k)
            start=ids[0] if ids and ids[0] in pool else pool[0]
            sig=(state.get('reset'),key(''.join(pool)))
            i=(prev[1]+1)%len(pool) if prev and prev[0]==sig else pool.index(start)
            sequence[k]=(sig,i)
            return [pool[i]]
    if not ids: raise ValueError('请先点击「浏览本地图库」选择图片')
    return ids[:1]

@lru_cache(maxsize=24)
def preview_bytes(path,v):
    import io
    with Image.open(path) as im:
        im.draft('RGB',(512,640))
        pic=ImageOps.exif_transpose(im)
        pic.thumbnail((512,640))
        out=io.BytesIO()
        pic.save(out,'WEBP',quality=89)
        return out.getvalue()

def cache_files():
    # Only files generated by the thumbnail writer, never arbitrary WebP files.
    for file in CACHE.glob('*.webp'):
        if not re.fullmatch(r'[0-9a-f]{32}\.webp',file.name) or linked(file):continue
        try:
            info=file.stat()
        except FileNotFoundError:
            continue
        if stat.S_ISREG(info.st_mode):yield info.st_mtime,info.st_size,file

def cache_info(clear=False, stale=False):
    if stale:
        from . import preferences as pref
        rows,_,errors,opt=scan(True)
        if CONFIG in pref.warnings or errors or any(not root['enabled'] for root in opt['roots']):
            raise ValueError('请先启用所有目录并解决扫描错误 / Enable all folders and resolve scan errors first.')
        live={key(i+r['v']) for i,r in rows.items()}
    with lock:
        if stale and stamp!=config_stamp():
            raise ValueError('配置已更改，请重试 / Settings changed. Try again.')
        if clear or stale:preview_bytes.cache_clear()
        count=total=removed=0
        for _,size,file in cache_files():
            if clear or (stale and file.stem not in live):
                file.unlink(missing_ok=True)
                removed+=1
            else:
                count+=1
                total+=size
        return dict(count=count,bytes=total,removed=removed)

def shrink_cache(limit):
    files=list(cache_files())
    excess=sum(item[1] for item in files)-limit*1048576
    if excess<=0:return
    for _,size,file in sorted(files):
        file.unlink(missing_ok=True)
        excess-=size
        if excess<=0:break

last_prune=0
def preview(i):
    return thumbnail(i)[0]

def thumbnail(i):
    global last_prune
    r,p,opt=lookup(i)
    v=version(p)
    with thumbs:
        dest=CACHE/(key(i+v)+'.webp')
        if opt.get('cache',True) and dest.exists():
            try:
                cached=dest.read_bytes()
                if (cached[:4]==b'RIFF' and cached[8:12]==b'WEBP'
                        and int.from_bytes(cached[4:8],'little')+8==len(cached)):
                    return cached,v
            except OSError: pass
        data=preview_bytes(p,v)
        if opt.get('cache',True):
            with lock:
                tmp=dest.with_suffix('.tmp')
                try:
                    tmp.write_bytes(data)
                    tmp.replace(dest)
                    if time.monotonic()-last_prune>60:
                        last_prune=time.monotonic()
                        shrink_cache(opt.get('limit',2048))
                except OSError:
                    # The in-memory preview is usable even if the cache is full or locked.
                    return data,None
        return data,v if opt.get('cache',True) else None

