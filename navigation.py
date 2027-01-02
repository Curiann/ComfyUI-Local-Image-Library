"""Browser navigation and shuffle bags shared by the UI and queued executions."""
import random
import threading
import time
from collections import OrderedDict
from . import preferences as pref
from . import library as lib

mutex=threading.RLock()
tracks=pref.load(pref.HISTORY,{}) if pref.config()['persist'] else {}
bags={}
# Queued prompts can contain identical snapshots of the same preview.
# Remember only the last actual output for each submitted batch.
run_lock=threading.Lock()
last_runs=OrderedDict()
def scope(s,uid):
    category=tuple(sorted(set(s['cats']))) if s.get('cats') else s.get('cat','')
    filters=(category,s.get('sub',''),s.get('q',''),bool(s.get('fav')))
    if s.get('omit'):filters+=(tuple(sorted(s['omit'])),)
    return lib.key(str(s.get('instance'))+'|'+str(uid)),lib.key(str(filters))

def flush():
    opt=pref.config()
    if opt['persist']: pref.store(pref.HISTORY,tracks)

def reset_preferences(old):
    with mutex:
        opt=pref.config()
        if old['persist'] and not opt['persist']:
            if pref.HISTORY not in pref.damaged:
                pref.HISTORY.unlink(missing_ok=True)
        if opt['persist'] and not old['persist']:
            # A fallback config can temporarily disable history on startup.
            # Re-read it before the first write, preserving malformed files.
            for owner,entries in pref.load(pref.HISTORY,{}).items():
                tracks.setdefault(owner,entries)
        if old['dedup']!=opt['dedup']:bags.clear()
        for group in tracks.values():
            for t in group.values(): trim(t,opt['capacity'])
        flush()

def trim(t,limit):
    cut=max(0,len(t['items'])-limit)
    if cut:
        del t['items'][:cut]
        if t['index']>=0:t['index']=max(0,t['index']-cut)

def recent_items(group,limit):
    # Older profiles marked executed images inside the per-filter browsing lists.
    if '_recent' not in group:
        entries=[]
        for key,tr in group.items():
            for item in tr['items']:
                if item.pop('used',False):
                    entries.append(dict(id=item['id'],scope=key,time=item.pop('used_at',item['time'])))
        entries.sort(key=lambda v:v['time'])
        group['_recent']={'items':entries[-limit:],'index':-1}
    return group['_recent']['items']

def record_recent(recent,which,i,limit):
    if recent and recent[-1]['id']==i and recent[-1]['scope']==which:
        recent.pop()
    recent.append(dict(id=i,scope=which,time=int(time.time()*1000)))
    del recent[:-limit]

def push(t,i,limit):
    items=t['items']
    k=t['index']
    if k>=0 and items[k]['id']==i:
        return
    del items[k+1:]
    items.append(dict(id=i,time=int(time.time()*1000)))
    t['index']=len(items)-1
    trim(t,limit)

def draw(pool,last,bag,dedup,*,consume=True):
    if not dedup:return random.choice(pool)
    if not bag['left']:
        bag['left']=pool[:]
        random.shuffle(bag['left'])
        if len(pool)>1 and bag['left'][-1]==last:
            bag['left'][0],bag['left'][-1]=bag['left'][-1],bag['left'][0]
    return bag['left'].pop() if consume else bag['left'][-1]

def shuffle_bag(k,pool,current,dedup,signature=None):
    signature=signature or lib.key(''.join(sorted(pool)))
    bag=bags.get(k)
    if not bag or bag['signature']!=signature:
        bag=bags[k]=dict(left=[],signature=signature)
        if dedup and len(pool)>1 and current in pool:
            bag['left']=[i for i in pool if i!=current]
            random.shuffle(bag['left'])
    return bag

def run_random(s,uid,read_image):
    owner,which=scope(s,uid)
    shown=next(iter(s.get('ids') or []),None)
    token=(owner,which,str(s.get('reset') or shown))
    with run_lock:
        rows,_,_,opt=lib.scan()
        pool=lib.matching(s,rows,set(lib.favorites()))
        if not pool:raise ValueError('当前筛选范围没有图片 / No matching images')
        previous=last_runs.get(token)
        if previous is None and shown is not None and shown not in pool:
            raise ValueError('当前图片已不在筛选范围内，请重新选图 / Reselect an image in the current filter')
        # Start with the selected image. Draw only when another execution starts.
        # Peek until decoding succeeds, without holding the UI lock during I/O.
        signature=lib.key(''.join(sorted(pool)))
        current=shown
        if previous is not None or current is None:
            with mutex:
                bag=shuffle_bag((owner,which),pool,previous,opt['dedup'],signature)
                current=draw(pool,previous,bag,opt['dedup'],consume=False)
                if current==previous and len(pool)>1:
                    current=random.choice([i for i in pool if i!=previous])
        values=read_image(current)
        with mutex:
            group=tracks.setdefault(owner,{})
            limit=opt['capacity']
            recent=recent_items(group,limit)
            t=group.setdefault(which,{'items':[],'index':-1})
            push(t,current,limit)
            record_recent(recent,which,current,limit)
            bag=shuffle_bag((owner,which),pool,current,opt['dedup'],signature)
            if current in bag['left']:bag['left'].remove(current)
            flush()
            last_runs[token]=current
            last_runs.move_to_end(token)
            if len(last_runs)>256:last_runs.popitem(last=False)
        return current,values

def navigate(s,uid,op,shown=None,index=None):
    rows,_,_,opt=lib.scan()
    if op=='forward' and opt['rightAction']=='random':op='random'
    owner,which=scope(s,uid)
    k=(owner,which)
    with mutex:
        group=tracks.setdefault(owner,{})
        limit=opt['capacity']
        recent=recent_items(group,limit)
        if op=='recent':return dict(items=recent[:],index=-1)
        if op=='clear_recent':
            recent.clear()
            flush()
            return {}
        if op=='clear':
            group.pop(which,None)
            flush()
            return {}
        t=group.setdefault(which,{'items':[],'index':-1})
        if op=='list':return dict(items=t['items'][:],index=t['index'])
        if op=='jump':
            if not isinstance(index,int) or not 0<=index<len(t['items']):raise ValueError('Invalid history entry')
            i=t['items'][index]['id']
            if i not in rows:raise ValueError('图片不可用 / Image unavailable')
            t['index']=index
            flush()
            return {'id':i}
        pool=lib.matching(s,rows,set(lib.favorites()))
        # A fixed image was already resolved and loaded by ID. A stale filter
        # must not invalidate it or add it to an unrelated browsing list.
        if op=='used' and shown not in pool:
            if shown not in rows:return {}
            record_recent(recent,which,shown,limit)
            flush()
            return {'id':shown}
        if not pool:
            if op=='visit': return {}
            raise ValueError('当前筛选范围没有图片 / No matching images')
        if t['index']<0 and shown in pool:
            push(t,shown,limit)
        last=t['items'][t['index']]['id'] if t['index']>=0 else shown
        bag=shuffle_bag(k,pool,last,opt['dedup'])
        if op in ('back','forward'):
            eligible=set(pool)
            delta=-1 if op=='back' else 1
            j=t['index']+delta
            while 0<=j<len(t['items']):
                i=t['items'][j]['id']
                if i in eligible:
                    t['index']=j
                    flush()
                    return {'id':i}
                j+=delta
            if delta<0:return {'id':shown,'boundary':True}
        if op=='resume' and t['index']>=0:
            current=t['items'][t['index']]['id']
            if current in pool:return {'id':current}
        if op in ('random','forward'):
            i=draw(pool,last,bag,opt['dedup'])
        elif op in ('resume','visit','used'):
            if shown not in pool:return {}
            i=shown
        else:raise ValueError('Invalid navigation')
        if i in bag['left']:bag['left'].remove(i)
        push(t,i,limit)
        if op=='used':
            record_recent(recent,which,i,limit)
        flush()
        return {'id':i}

