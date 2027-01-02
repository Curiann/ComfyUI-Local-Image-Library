"""Local profile storage and v5 import. No user data belongs in the plugin tree."""
import json
import os
import shutil
import threading
import uuid
from pathlib import Path
import folder_paths

BASE = Path(__file__).resolve().parent
HOME = Path(folder_paths.get_user_directory())/'default'/'Local-Image-Library'
CACHE = HOME/'cache'
CONFIG = HOME/'library.json'
FAV = HOME/'favorites.json'
HISTORY = HOME/'history.json'
lock = threading.RLock()
defaults = dict(roots=[],disabled=[],recursive=True,merge=False,cache=True,limit=2048,prompt=0,promptSeparator='',
                lang='auto',dedup=True,rightAction='forward',persist=False,capacity=200,autoScan=True,remember=True,
                cols=6,flow=False,sort='name',keys=True,showPathNumbers=True)

# Never overwrite a damaged profile without first preserving the original.
warnings = {}
damaged = set()

def _write(path, buf):
    tmp=path.with_suffix('.'+uuid.uuid4().hex+'.tmp')
    try:
        tmp.write_bytes(buf)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)

def store(path, data):
    with lock:
        path.parent.mkdir(parents=True,exist_ok=True)
        if path in warnings and path not in damaged:
            raise ValueError('请检查文件读写权限 / Check file permissions.')
        if path in damaged and path.exists():
            recovery=path.with_suffix('.damaged-'+uuid.uuid4().hex[:10]+'.json')
            shutil.copy2(path,recovery)
        if path==CONFIG and path.exists() and path not in damaged:
            original=path.read_bytes()
            try:
                _validate(CONFIG,json.loads(original.decode('utf-8-sig')))
            except (ValueError,RecursionError,TypeError,KeyError,AttributeError):
                raise ValueError('配置已损坏，请重新打开图库 / Damaged settings. Reopen the library.')
            _write(HOME/'library.previous.json',original)
        _write(path,json.dumps(data,ensure_ascii=False,indent=2).encode('utf8'))
        damaged.discard(path)
        warnings.pop(path,None)

def _validate(path,value):
    if path==FAV:
        if not isinstance(value,list) or not all(isinstance(i,str) for i in value):
            raise ValueError('Invalid favorites')
    if path==HISTORY:
        for group in value.values():
            for track in group.values():
                entries=track['items']
                n=track['index']
                if not isinstance(entries,list) or type(n)!=int or not -1<=n<len(entries):
                    raise ValueError('Invalid history')
                for item in entries:
                    if not isinstance(item['id'],str) or type(item['time']) not in (int,float):
                        raise ValueError('Invalid history entry')
    if path==CONFIG:
        _options(value)
        for item in value['roots']:
            if not isinstance(item.get('path'),str) or '\x00' in item['path']:
                raise ValueError('Invalid folder')
            folder_path=Path(item['path'])
            if (not folder_path.is_absolute() or item['path'].startswith(('//','\\\\'))
                    or folder_path==Path(folder_path.anchor) or '..' in folder_path.parts
                    or folder_path.is_relative_to(BASE) or folder_path.is_relative_to(HOME)):
                raise ValueError('Invalid folder')
            if type(item['enabled']) is not bool:raise ValueError('Invalid folder switch')
            names(item.get('hidden',[]))
    return value

def load(path, fallback):
    with lock:
        try:
            raw=path.read_text('utf-8-sig')
        except FileNotFoundError:
            if path!=CONFIG:return fallback
            raw=''
        except UnicodeError:
            raw=''
        except OSError:
            if path not in warnings:
                warnings[path]=path.name+' 无法读取，请检查权限 / Check file permissions.'
            return fallback
        try:
            value=_validate(path,json.loads(raw))
        except (ValueError,RecursionError,KeyError,TypeError,AttributeError):
            damaged.add(path)
            warnings[path]=path.name+' 损坏或缺失，暂用默认值。原数据将在下次写入前备份。 / Invalid data. Using defaults until saved.'
            if path==CONFIG:
                try:
                    previous=_validate(CONFIG,json.loads((HOME/'library.previous.json').read_text('utf-8-sig')))
                except (OSError,ValueError,RecursionError,KeyError,TypeError,AttributeError):
                    pass
                else:
                    warnings[path]='配置文件异常，暂用上次备份。请核对目录后保存。 / Check restored settings before saving.'
                    return previous
            return fallback
        damaged.discard(path)
        warnings.pop(path,None)
        return value

def config_stamp():
    try:return CONFIG.read_bytes()
    except OSError:return None

def migrate():
    with lock:
        if CONFIG.exists() or (HOME/"library.previous.json").exists(): return
        HOME.mkdir(parents=True,exist_ok=True)
        old=BASE/'config'
        for src in (old/'library.json',old/'favorites.json'):
            if src.is_file():
                backup=HOME/'backup-v5'/src.name
                backup.parent.mkdir(exist_ok=True)
                if not backup.exists(): shutil.copy2(src,backup)
        if not FAV.exists(): store(FAV,load(old/'favorites.json',[]))
        store(CONFIG,{**defaults,**load(old/'library.json',{})})

def config():
    options={**defaults,**load(CONFIG,{})}
    # Migrate the former hyphen-only choice without renumbering other modes.
    if options['prompt']==1:
        options.update(prompt=5,promptSeparator='-')
    return options

def _contains(parent,child):
    if child.is_relative_to(parent):return True
    # Case and Unicode spelling can differ on case-insensitive macOS volumes.
    if os.name=='nt' or len(child.parts)<len(parent.parts):return False
    try:
        return parent.samefile(Path(*child.parts[:len(parent.parts)]))
    except OSError:
        return False

def folder(value):
    if not isinstance(value,str): raise ValueError('Invalid folder')
    raw=value.strip()
    if len(raw)>=2 and raw[0] in ('"',"'") and raw[-1]==raw[0]:
        raw=raw[1:-1]
    if raw.lower().startswith('file:'):
        from urllib.parse import urlsplit,unquote
        uri=urlsplit(raw)
        if uri.netloc.lower() not in ('','localhost') or uri.query or uri.fragment:
            raise ValueError('请选择本机目录 / Choose a local folder')
        raw=unquote(uri.path,errors='strict')
        if os.name=='nt' and len(raw)>2 and raw[0]=='/' and raw[2]==':':
            raw=raw[1:]
    if raw.startswith('~/'):
        raw=str(Path(raw).expanduser())
    if not raw or "\x00" in raw or raw.startswith(('//','\\\\')) or not Path(raw).is_absolute():
        raise ValueError('请填写本地绝对路径 / Enter a local absolute path')
    p=Path(raw).resolve()
    if p==Path(p.anchor) or _contains(BASE,p) or _contains(HOME,p):
        raise ValueError('请选择具体的图片目录 / Choose a dedicated image folder')
    return p

def names(values):
    if not isinstance(values,list) or not all(isinstance(v,str) and len(v)<512 for v in values):
        raise ValueError('Invalid categories')
    return list(dict.fromkeys(values))

def _options(raw):
    if not isinstance(raw,dict) or not isinstance(raw.get('roots'),list): raise ValueError('Invalid configuration')
    out={k:raw.get(k,v) for k,v in defaults.items()}
    for k,v in defaults.items():
        if type(out[k]) is not type(v): raise ValueError('Invalid '+k)
    if out['rightAction'] not in ('forward','random'): raise ValueError('Invalid right arrow action')
    if out['lang'] not in ['auto','zh','en'] or out['sort'] not in ['name','desc','mtime','ctime','size','area']:
        raise ValueError('Invalid preferences')
    if out['cols'] in (3,4): out['cols']=5  # Legacy gallery preferences
    for k,a,b in [('cols',5,20),('capacity',10,2000),('limit',32,102400),('prompt',0,5)]:
        if not a<=out[k]<=b: raise ValueError(f'{k}: {a} – {b}')
    out['disabled']=names(out['disabled'])
    return out

def checked(raw):
    out=_options(raw)
    existing={Path(r['path']) for r in config()['roots']}
    roots=[]
    for item in out['roots']:
        if not isinstance(item,dict): raise ValueError('Invalid folder')
        p=folder(item.get('path'))
        if any(_contains(q,p) or _contains(p,q) for q in roots):
            raise ValueError('目录重复或互相包含 / Duplicate or nested folders')
        if p not in existing and not p.is_dir():
            raise ValueError('目录不存在 / Folder not found: '+str(p))
        roots.append(p)
    out['roots']=[dict(path=str(p),enabled=r.get('enabled') is True,hidden=names(r.get('hidden',[])))
                  for p,r in zip(roots,out['roots'])]
    return out

migrate()

