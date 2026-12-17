import {deliverFaceModel} from './face.mjs'
import {createDesktop} from './desktop.mjs'
import {createReadStream} from 'node:fs'
import {realpath, stat} from 'node:fs/promises'
import {extname, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {pipeline} from 'node:stream/promises'
import {once} from 'node:events'

export const inject = ['webServer']
const directory = fileURLToPath(new URL('./web/',import.meta.url))
const types = {
  '.wasm':'application/wasm','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8',
  '.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml',
  '.mp4':'video/mp4','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg','.zip':'application/zip'
}
const end = (res,code,msg='') => {res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8'});res.end(msg)}
function localOwner(req,peer){
  if(peer?.principal?.kind!=='owner' || peer.signal?.aborted)return false
  const address=req.socket?.remoteAddress?.replace(/^::ffff:/i,'')
  return address==='::1' || /^127(?:\.\d{1,3}){3}$/.test(address||'')
}
export async function asset(req,res,path,options={}) {
  if(path==='camera.html'&&!options.camera)return end(res,404)
  if(path==='runtime/mediapipe/face_landmarker.task')return options.camera?deliverFaceModel(res):end(res,404)
  if(path==='desktop.html'&&!options.desktop)return end(res,404)
  if (!['GET','HEAD'].includes(req.method)) return end(res,405)
  if (!path || path.includes('\\') || path.includes(':') || path.includes('\0') ||
      path.split('/').some(p=>!p || p.startsWith('.'))) return end(res,404)
  const root=await realpath(directory)
  const file=await realpath(resolve(root,path))
  if(!file.startsWith(root+sep)) return end(res,404)
  const meta=await stat(file)
  if(!meta.isFile())return end(res,404)
  const ext=extname(file).toLowerCase()
  res.setHeader('Content-Type',types[ext]||'application/octet-stream')
  res.setHeader('Cache-Control',['.html','.js','.css'].includes(ext)?'no-store':'private, max-age=3600')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(ext==='.html'&&path!=='index.html'&&path!=='desktop.html'&&path!=='camera.html')res.setHeader('Content-Security-Policy',"sandbox allow-scripts allow-pointer-lock; default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'unsafe-eval' blob:; img-src data: blob:; media-src data: blob:; font-src data:; worker-src blob:")
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  const start=range?Number(range[1]):0
  const last=Math.min(meta.size-1,range?.[2]?Number(range[2]):meta.size-1)
  res.setHeader('Accept-Ranges','bytes')
  // A bundler may emit an empty side-effect module. A regular GET is still valid.
  if(!range&&meta.size===0){
    res.writeHead(200,{'Content-Length':0});res.end();return
  }
  if(start>=meta.size||last<start){
    res.setHeader('Content-Range','bytes */'+meta.size)
    res.writeHead(416);res.end();return
  }
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+last+'/'+meta.size)
  res.setHeader('Content-Length',last-start+1)
  res.writeHead(range?206:200)
  if(req.method==='HEAD')return res.end()
  await pipeline(createReadStream(file,{start,end:last}),res)
}
async function catalog(llm){
  if(!llm)return []
  const available=await Promise.all(llm.listProviders().map(async ({id:provider})=>{
    try{
      const models=await llm.listModels(provider)
      return models.map(({id:model,name,maxTokens})=>({provider,model,name,maxTokens}))
    }catch{return []}
  }))
  return available.flat()
}
async function reply(req,res,llm,hostSignal){
  if(req.method!=='POST'||req.headers['x-yumechat']!=='chat'||!/^application\/json\b/i.test(req.headers['content-type']||''))return end(res,403)
  const controller=new AbortController()
  const signal=AbortSignal.any([controller.signal,hostSignal,AbortSignal.timeout(240000)])
  res.once('close',()=>controller.abort())
  let bytes=0
  const buffers=[]
  for await(const chunk of req){
    if((bytes+=chunk.length)>2_000_000)return end(res,413,'对话内容过长，请新建会话。')
    buffers.push(chunk)
  }
  let body
  try{body=JSON.parse(Buffer.concat(buffers).toString())}catch{return end(res,400,'无效的 JSON。')}
  const {messages,provider,model,maxTokens}=body||{}
  if(!Array.isArray(messages)||!messages.length||messages.length>1024||
      messages.some(m=>!m||!['user','assistant','system'].includes(m.role)||typeof m.content!=='string'))return end(res,400,'消息格式不正确。')
  const options=await catalog(llm)
  // Never dispatch a draft to a different provider when a saved route disappears.
  const fixedProvider=provider!=null&&provider!==''&&provider!=='auto'
  const fixedModel=model!=null&&model!==''&&model!=='auto'
  const candidates=options.filter(r=>(!fixedProvider||r.provider===provider)&&(!fixedModel||r.model===model))
  const route=candidates.find(r=>/deepseek/i.test(r.provider)&&/flash/i.test(r.model))||candidates[0]
  if(!route&&(fixedProvider||fixedModel))return end(res,409,'所选提供方或模型已不可用，请重新选择模型。')
  if(!route)return end(res,503,'请在 Agent 的 Harness 设置中登录并选择可用模型。')
  const controls={provider:route.provider,model:route.model}
  if(Number.isInteger(maxTokens)&&maxTokens>0) controls.maxTokens=Math.min(maxTokens,route.maxTokens||16384,16384)
  const call=await llm.prepareCall(controls,signal)
  const conversation=messages.filter(m=>m.role!=='system').map(m=>({
    id:randomUUID(),role:m.role,content:[{type:'text',text:m.content}],
    source:m.role==='assistant'?{kind:'model',provider:route.provider,model:route.model}:{kind:'dsh-yumechat'}
  }))
  res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform'})
  let sent=false
  for await(const item of call.stream({...call.config,signal,sessionId:randomUUID(),
      system:messages.filter(m=>m.role==='system').map(m=>m.content).join('\n\n'),messages:conversation})){
    signal.throwIfAborted()
    if(item.type==='text-delta'&&item.text){
      sent=true
      if(!res.write(JSON.stringify({delta:item.text})+'\n'))await once(res,'drain',{signal})
    }
  }
  res.end(JSON.stringify(sent?{done:true}:{error:'模型未返回文字，请在 Agent 中检查模型和登录状态。'})+'\n')
}
export function apply(ctx){
  const active=new AbortController()
  let llm
  const desktop=desktopRoutes()
  ctx.inject(['llm'],scope=>{llm=scope.llm;scope.effect(()=>()=>{llm=undefined})})
  ctx.effect(()=>{
    const dispose=ctx.webServer.register({
      // Harness adds the slash when matching children of a prefix.
      kind:'prefix',path:'/yumechat',auth:'required',
      async handler(req,res,peer){
        if(!localOwner(req,peer))return end(res,403)
        let path
        try{
          const pathname=new URL(req.url,'http://local').pathname
          if(!pathname.startsWith('/yumechat/'))return end(res,404)
          path=decodeURIComponent(pathname.slice('/yumechat/'.length))
          if(path==='chat')return await reply(req,res,llm,peer.signal?AbortSignal.any([active.signal,peer.signal]):active.signal)
          if(path==='desktop'||path.startsWith('desktop/'))return await desktop.handle(req,res,path)
          if(path==='speech'){
            if(req.method!=='POST'||req.headers['x-yumechat']!=='speech')return end(res,403)
            const {handleSpeech}=await import('./speech.mjs')
            return await handleSpeech(req,res,peer.signal?AbortSignal.any([active.signal,peer.signal]):active.signal)
          }
          if(path==='catalog.json'){
            if(req.method!=='GET')return end(res,405)
            res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
            return res.end(JSON.stringify(await catalog(llm)))
          }
          return await asset(req,res,path)
        }catch{
          if(res.destroyed||res.writableEnded)return
          if(res.headersSent){
            if(path==='chat')res.end(JSON.stringify({error:'生成中断，请检查 Harness 的模型设置或网络。'})+'\n')
            else res.destroy()
          }else if(path==='speech')end(res,502,'语音服务暂时不可用。')
          else if(path==='chat')end(res,502,'调用失败，请在 Agent 中检查模型、账号额度与网络。')
          else end(res,404)
        }
      }
    })
    return ()=>{active.abort();dispose();return desktop.dispose()}
  },'YumeChat embedded workspace')
}

// Imported files stay in memory for the lifetime of this desktop model. Only the
// authenticated window for the selected id can fetch them from its private origin.
function desktopRoutes(){
  const limit=384*1024*1024
  let files=new Map(), bytes=0, key='', cleanTimer
  const clear=()=>{clearTimeout(cleanTimer);files.clear();bytes=0;key=''}
  const desk=createDesktop({asset(req,res,path,options){
    if(!path.startsWith('local/'))return asset(req,res,path,options)
    const item=files.get(path)
    if(!item||!options.desktop||!key||key!==options.localKey)return end(res,404)
    res.writeHead(200,{'Content-Length':item.length,'Content-Type':types[extname(path).toLowerCase()]||'application/octet-stream',
      'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'})
    res.end(req.method==='HEAD'?undefined:item)
  }})
  let face=null,seq=0,idle,notify
  function changed(value){
    face=value;seq++
    if(desk.status().open)desk.update({face})
    if(notify)notify()
  }
  const camera=createDesktop({asset,camera:true,onFace:changed})
  function keepCamera(){
    clearTimeout(idle)
    idle=setTimeout(()=>{camera.close();changed(null)},20000)
    idle.unref?.()
  }
  async function read(req,max){
    let length=0
    const chunks=[]
    for await (const chunk of req){
      length+=chunk.length
      if(length>max)throw Error('limit')
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  async function handle(req,res,path){
    if(req.method!=='POST'||req.headers['x-yumechat']!=='desktop')return end(res,403)
    try{
      if(path.startsWith('desktop/upload/')){
        const file=path.slice('desktop/upload/'.length)
        const id=file.split('/')[0]
        if(!/^local-[a-f0-9-]{36}$/.test(id)||file.length>1120||file.split('/').some(p=>!p||p.startsWith('.')||/[\\:\x00]/.test(p))||
           !/\.(?:json|moc3?|mtn|png|webp|jpe?g|mp3|wav|ogg|m4a)$/i.test(file))return end(res,400)
        if(id!==key){clear();key=id}
        const b=await read(req,limit-bytes)
        if(files.size>=4096||key!==id||b.length+bytes>limit)return end(res,413)
        bytes+=b.length-(files.get('local/'+file)?.length||0)
        files.set('local/'+file,b)
        clearTimeout(cleanTimer)
        cleanTimer=setTimeout(()=>{if(!desk.status().open)clear()},120000)
        return end(res,204)
      }
      if(path!=='desktop')return end(res,404)
      const {action,state}=JSON.parse((await read(req,512*1024)).toString())
      if(state&&typeof state!=='object')return end(res,400)
      let result
      if(action==='camera-open'){
        try{
          result=await camera.open({width:320,height:258,mirror:state?.mirror!==false,theme:String(state?.theme||'greenhouse').slice(0,20)})
          keepCamera()
        }catch(e){return end(res,503,e.message)}
      }else if(action==='camera-close'){result=camera.close();changed(null);clearTimeout(idle)}
      else if(action==='camera-update')result=camera.update({mirror:!!state?.mirror,theme:String(state?.theme||'greenhouse').slice(0,20)})
      else if(action==='camera-frame'){
        if(camera.status().open){
          keepCamera()
          if(state?.seq===seq)await new Promise(resolve=>{
            notify?.()
            const done=()=>{clearTimeout(timer);notify=undefined;resolve()}
            const timer=setTimeout(done,750)
            notify=done
          })
        }
        result={open:camera.status().open,seq,face}
      }else if(action==='open'||action==='update'){
        if(state?.model){
          const id=state.model.id
          if(!['11','Hiyori','ATRI'].includes(id)&&(!key||key!==id))return end(res,409,'请重新选择桌面模型。')
          if(id!==key)clear()
          state.localKey=key
        }
        if(action==='open'){
          try{result=await desk.open(state)}
          catch(e){clear();return end(res,503,e.message)}
        }else result=desk.update(state)
      }else if(action==='close'){result=desk.close();clear()}
      else if(action==='status'){result=desk.status();if(!result.open&&key)clear()}
      else return end(res,400)
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(result))
    }catch{return end(res,400,'无法同步桌面角色，请检查模型大小或重新打开。')}
  }
  return {handle,dispose:()=>{clear();clearTimeout(idle);return Promise.all([camera.dispose(),desk.dispose()])}}
}
