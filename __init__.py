import asyncio, ipaddress, json
from aiohttp import web
from server import PromptServer
import torch
import numpy as np
from PIL import Image, ImageOps
from . import library as lib, navigation, preferences as pref
from .management import manage, reveal

WEB_DIRECTORY='./web'
routes=PromptServer.instance.routes

def local(req):
    from urllib.parse import urlsplit
    host=urlsplit('//'+req.host).hostname
    origin=req.headers.get('Origin')
    if (host not in ('127.0.0.1','localhost','::1') or req.headers.get('X-Forwarded-For')
            or req.headers.get('Forwarded') or (origin and urlsplit(origin).netloc!=req.host)
            or not req.remote or not ipaddress.ip_address(req.remote).is_loopback):
        raise web.HTTPForbidden(text='仅限本机访问')

def listing(force):
    rows,cats,errors,opt=lib.scan(force)
    return dict(options=opt,sources=lib.sources,rows=list(rows.values()),cats=cats,errors=errors[:8],favorites=lib.favorites(),
                warnings=list(pref.warnings.values()),
                configured=any(r['enabled'] for r in opt.get('roots',[])))

@routes.get('/lil/list')
async def catalog(req):
    local(req)
    try:
        return web.json_response(await asyncio.to_thread(listing,req.query.get('refresh')=='1'),
                                 headers={'Cache-Control':'no-store'})
    except (ValueError,OSError) as e:
        return web.json_response({'error':str(e)},status=400)

@routes.post('/lil/manage')
async def management(req):
    local(req)
    if req.headers.get('X-LIL')!='1' or req.content_type!='application/json':raise web.HTTPForbidden()
    try:
        data=await req.json()
        return web.json_response(await asyncio.to_thread(manage,data))
    except (ValueError,OSError,TypeError,KeyError,RuntimeError) as e:
        return web.json_response({'error':str(e)},status=400)

@routes.get('/lil/pic/{id}')
async def picture(req):
    local(req)
    i=req.match_info['id']
    try:
        if req.query.get('thumb'):
            data,version=await asyncio.to_thread(lib.thumbnail,i)
            versioned=version and req.query.get('v')==version
            policy='private, max-age=86400, immutable' if versioned else 'no-store'
            return web.Response(body=data,content_type='image/webp',headers={'Cache-Control':policy})
        _,p,_=await asyncio.to_thread(lib.lookup,i)
        if p.suffix.lower() in ('.tif','.tiff','.bmp','.avif','.gif','.webp','.png'):
            def render():
                import io
                with Image.open(p) as im:
                    if p.suffix.lower() in ('.webp','.png') and not getattr(im,'is_animated',False): return None
                    out=io.BytesIO()
                    ImageOps.exif_transpose(im).convert('RGBA').save(out,'PNG')
                    return out.getvalue()
            data=await asyncio.to_thread(render)
            if data: return web.Response(body=data,content_type='image/png')
        return web.FileResponse(p,headers={'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'})
    except (OSError,ValueError): raise web.HTTPNotFound()

@routes.post('/lil/action')
async def action(req):
    local(req)
    if req.headers.get('X-LIL')!='1': raise web.HTTPForbidden()
    data=await req.json()
    try:
        i=data['id']
        if data['action']=='show':
            await asyncio.to_thread(reveal,i)
            return web.json_response({})
        if data['action']=='favorite':
            return web.json_response(await asyncio.to_thread(lib.favorites,i,data['on']))
    except (KeyError,ValueError,OSError): pass
    raise web.HTTPBadRequest()

class LocalImageLibrary:
    CATEGORY='image'
    SEARCH_ALIASES=['本地图库','本地图片库','Local Image Library']
    FUNCTION='load'
    RETURN_TYPES=('IMAGE','MASK','STRING','INT','INT')
    RETURN_NAMES=('image','mask','prompt','width','height')

    @classmethod
    def INPUT_TYPES(cls):
        return {'required':{'selection':('STRING',{'default':'{}','hidden':True,'socketless':True})},'hidden':{'unique_id':'UNIQUE_ID'}}

    @classmethod
    def IS_CHANGED(cls,selection,**kwargs):
        s=json.loads(selection)
        if s.get('mode') in (2,3): return float('nan')
        versions=[]
        for i in s.get('ids',[])[:1]:
            _,p,opt=lib.lookup(i)
            versions.append((lib.version(p),lib.prompt(p,opt)))
        return (selection,versions)

    def load(self,selection,unique_id=None):
        s=json.loads(selection)
        ui={'lil_reset':[s.get('reset')]}
        if s.get('mode')==2:
            i,values=navigation.run_random(s,unique_id,lambda item:self._read(s,item))
        else:
            i=lib.choose(s,unique_id)[0]
            values=self._read(s,i)
            navigation.navigate(s,unique_id,'used',i)
        ui['lil_ids']=[i]
        return {'ui':ui,'result':values}

    @staticmethod
    def _read(s,i):
        _,p,opt=lib.lookup(i)
        with Image.open(p) as im:
            img=ImageOps.exif_transpose(im).convert('RGBA')
            rect=s.get('crops',{}).get(i)
            if rect:
                x,y,u,v=[max(0,min(1,float(t))) for t in rect]
                left=min(img.width-1,int(x*img.width+.5))
                top=min(img.height-1,int(y*img.height+.5))
                img=img.crop((left,top,max(left+1,int(u*img.width+.5)),max(top+1,int(v*img.height+.5))))
            a=torch.from_numpy(np.array(img,dtype=np.float32)/255.)
            return (a[None,:,:,:3].contiguous(),1-a[None,:,:,3],lib.prompt(p,opt),img.width,img.height)

NODE_CLASS_MAPPINGS={'LocalImageLibrary':LocalImageLibrary}
NODE_DISPLAY_NAME_MAPPINGS={'LocalImageLibrary':'Local Image Library'}

