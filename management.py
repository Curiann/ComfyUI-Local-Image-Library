"""Local-only management actions. Only confirmed trash requests remove source images."""
import json
import os
import shutil
import subprocess
import sys
import threading
from . import library as lib, preferences as pref, navigation

dialog_lock=threading.Lock()
_TK_PICKER="""import tkinter as tk,sys
from tkinter import filedialog
w=tk.Tk()
w.withdraw()
try:
    w.attributes('-topmost', True)
except tk.TclError:
    pass
p=filedialog.askdirectory(parent=w,mustexist=True,title='Local Image Library')
w.destroy()
sys.stdout.buffer.write(p.encode('utf-8'))
"""
_FINDER_PICKER="""try
    return POSIX path of (choose folder with prompt "Local Image Library")
on error number -128
    return ""
end try"""

def _pickers():
    if sys.platform=='darwin':
        yield ['/usr/bin/osascript','-e',_FINDER_PICKER]
    elif sys.platform.startswith('linux'):
        dialogs=[['zenity','--file-selection','--directory','--title=Local Image Library'],
                 ['kdialog','--getexistingdirectory']]
        if 'kde' in os.environ.get('XDG_CURRENT_DESKTOP','').lower():
            dialogs.reverse()
        for cmd in dialogs:
            if shutil.which(cmd[0]):
                yield cmd
    yield [sys.executable,'-I','-c',_TK_PICKER]

def picker():
    if not dialog_lock.acquire(False): raise ValueError('选择窗口已打开 / Folder picker already open')
    try:
        for cmd in _pickers():
            try:
                res=subprocess.run(cmd,capture_output=True,
                                   creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                if res.returncode==0:
                    return dict(path=res.stdout.decode('utf-8').removesuffix('\n'))
                # A cancelled native picker must not reopen a second dialog.
                if res.returncode==1 and cmd[0] in ('zenity','kdialog'):
                    return dict(path='')
            except (OSError,UnicodeError):
                continue
        raise ValueError('无法打开选择窗口，请粘贴目录路径 / Paste the folder path instead')
    finally:
        dialog_lock.release()

def _desktop_command(args):
    try:
        return subprocess.run(args,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                              timeout=5).returncode==0
    except (OSError,subprocess.TimeoutExpired):
        return False

def _open_folder(path):
    if not path.is_dir():raise ValueError('目录不可用 / Folder unavailable')
    if sys.platform=='win32':
        os.startfile(str(path))
        return
    if sys.platform=='darwin':
        if _desktop_command(['/usr/bin/open',str(path)]):return
    else:
        for cmd in (['xdg-open',str(path)],['gio','open',str(path)]):
            if _desktop_command(cmd):return
    raise ValueError('无法打开目录，请检查桌面环境和访问权限 / Check your file manager and folder permissions')

def reveal(image_id):
    # Only accept an indexed image, never a path from the request.
    _,path,_=lib.lookup(image_id)
    if sys.platform=='win32':
        subprocess.Popen([os.path.join(os.environ['SystemRoot'],'explorer.exe'),'/select,',str(path)])
        return
    if sys.platform=='darwin':
        if _desktop_command(['/usr/bin/open','-R',str(path)]):return
    elif sys.platform.startswith('linux'):
        bus='org.freedesktop.FileManager1'
        if _desktop_command(['gdbus','call','--session','--dest',bus,
                             '--object-path','/org/freedesktop/FileManager1',
                             '--method',bus+'.ShowItems',json.dumps([path.as_uri()]),"''"]):
            return
    _open_folder(path.parent)



def inspect(path):
    p=pref.folder(path)
    if not p.is_dir():raise ValueError('目录不可用 / Folder unavailable')
    names=[]
    loose=False
    for f in p.iterdir():
        if lib.linked(f):continue
        if f.is_dir() and not f.name.startswith(('.','$')) and f.name!='System Volume Information':
            names.append(f.name)
        if f.is_file() and f.suffix.lower() in lib.EXT:loose=True
    if loose and '未分类' not in names:names.append('未分类')
    return dict(path=str(p),categories=sorted(names,key=lib.natural),online=True)

def trash_image(data):
    if data.get('confirmed') is not True or not isinstance(data.get('id'),str):
        raise ValueError('请确认删除 / Confirmation required')
    try:
        from send2trash import send2trash
    except ImportError:
        raise RuntimeError('回收站组件不可用 / Send2Trash is unavailable')
    with lib.scan_lock:
        i=data['id']
        row,path,opt=lib.lookup(i)
        if (path.suffix.lower() not in lib.EXT or row['v']!=data.get('version')
                or lib.version(path)!=row['v'] or not any(
                    root['enabled'] and path.is_relative_to(root['path']) for root in opt['roots'])):
            raise ValueError('图片已变更，请刷新后重试 / Image changed. Refresh and try again.')
        send2trash(str(path))
        lib.snapshot=None
        if path.exists():
            raise OSError('未能移入回收站 / Could not move image to trash')
        try:
            with pref.lock:
                favorites=pref.load(pref.FAV,[])
                if i in favorites:
                    pref.store(pref.FAV,[v for v in favorites if v!=i])
        except OSError:
            # A profile write failure must not prevent the gallery from refreshing.
            import logging
            logging.getLogger(__name__).warning('Image moved to trash, favorites update failed',exc_info=True)
    return {}

def manage(data):
    if not isinstance(data,dict):raise ValueError('Invalid request')
    op=data['op']
    if op=='trash_image':return trash_image(data)
    if op=='progress':return dict(lib.progress)
    if op=='cancel':
        if lib.progress['active']:lib.cancel.set()
        return {}
    if op=='picker':return picker()
    if op=='inspect':return inspect(data['path'])
    if op=='prompt_preview':
        mode=data['mode']
        if type(mode) is not int or not 0<=mode<=5:raise ValueError('Invalid prompt mode')
        _,path,_=lib.lookup(data['id'])
        text,source=lib.prompt_info(path,mode,data.get('promptSeparator',''))
        return dict(text=text,source=source)
    if op=='navigation':
        return navigation.navigate(data['state'],str(data['uid']),data['move'],data.get('shown'),data.get('index'))
    if op=='options':return dict(options=pref.config(),defaults=pref.defaults,sources=lib.sources)
    if op=='save':
        with lib.scan_lock:
            old=pref.config()
            opt=pref.checked(data['options'])
            if data.get('previous',old)!=old:raise ValueError('配置已更新，请重新打开 / Settings changed. Reopen the panel.')
            if opt!=old or pref.CONFIG in pref.warnings:
                pref.store(pref.CONFIG,opt)
                try:lib.scan(True)
                except Exception:
                    pref.store(pref.CONFIG,old)
                    raise
        navigation.reset_preferences(old)
        return dict(options=opt)
    if op=='cache':
        return lib.cache_info(data.get('clear') is True,data.get('stale') is True)
    if op=='open':
        path=pref.BASE
        if 'index' in data:
            roots=pref.config()['roots']
            i=data['index']
            if type(i) is not int or not 0<=i<len(roots):raise ValueError('Invalid folder index')
            path=pref.folder(roots[i]['path'])
        _open_folder(path)
        return {}
    raise ValueError('Unknown operation')

