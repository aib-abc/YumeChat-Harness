import {audioBus} from '../../src/renderer/src/lib/audioBus'
import type {TTSConfig,VoicePreset,ChatSession} from '../../src/shared/types'

// References in chat history survive reloads without copying large data URLs into sessions.
const prefix='ym-clip:'
const pending=new Map<AbortController,string>()
const transient=new Map<string,Blob>()
const wakeups:Array<()=>void>=[]
let busy=0,revision=0
const maxBytes=96*1024*1024
let dbPromise:Promise<IDBDatabase>|undefined
function database(){
  return dbPromise??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('yumechat.sound',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('clips').createIndex('time',['time','bytes'])
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  })
}
async function read(key:string):Promise<Blob|undefined>{
  if(transient.has(key))return transient.get(key)
  const db=await database()
  return new Promise((resolve,reject)=>{
    const q=db.transaction('clips').objectStore('clips').get(key)
    q.onsuccess=()=>resolve(q.result?.blob)
    q.onerror=()=>reject(q.error)
  })
}
async function write(key:string,blob:Blob){
  try{
    const db=await database()
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('clips','readwrite'),s=tx.objectStore('clips')
      s.put({time:Date.now(),bytes:blob.size,blob},key)
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(tx.error)
      // Use metadata only when trimming. No PCM decoding or text retained here.
      const q=s.index('time').openKeyCursor(null,'prev')
      let bytes=0,rows=0
      q.onsuccess=()=>{
        const c=q.result
        if(!c)return
        bytes+=(c.key as number[])[1]
        if(bytes>maxBytes||++rows>320)s.delete(c.primaryKey)
        c.continue()
      }
    })
  }catch{
    transient.set(key,blob)
    if(transient.size>16)transient.delete(transient.keys().next().value!)
  }
}
export async function restoreClips(sessions:ChatSession[]){
  const available=new Set<string>()
  try{
    const db=await database()
    const keys=await new Promise<IDBValidKey[]>((resolve,reject)=>{
      const req=db.transaction('clips').objectStore('clips').getAllKeys()
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
    keys.forEach(key=>available.add(String(key)))
  }catch{}
  for(const session of sessions)for(const m of session.messages){
    if(m.voice?.some(c=>!available.has(c.url)))m.voice=[]
  }
  return sessions
}
type Request={cfg:TTSConfig;voice:VoicePreset;text:string;group:string;seq:number}
async function call(body:object,signal:AbortSignal){
  const r=await fetch('/yumechat/speech',{method:'POST',headers:{'x-yumechat':'speech','Content-Type':'application/json'},body:JSON.stringify(body),signal})
  if(!r.ok){
    const message=await r.text()
    throw Error(message&&message.length<200&&!message.includes('<')?message:'语音服务未响应，请检查连接。')
  }
  return r
}
async function synth({cfg,voice,text,group}:Request){
  const now=performance.now()
  const c=new AbortController()
  pending.set(c,group)
  let started=false
  const limit=cfg.engine==='edge'?2:1
  try{
    if(!text.trim())throw Error('请输入要朗读的文字。')
    while(busy>=limit){await new Promise<void>(r=>wakeups.push(r));c.signal.throwIfAborted()}
    busy++;started=true
    const signal=AbortSignal.any([c.signal,AbortSignal.timeout(Math.max(8000,Math.min(cfg.timeoutMs||60000,90000)))])
    // No general settings object or actor biography is sent to the speech endpoint.
    const config=cfg.engine==='edge'
      ? {engine:cfg.engine,edgeVoice:cfg.edgeVoice,edgeRate:cfg.edgeRate,edgePitch:cfg.edgePitch}
      : {engine:cfg.engine,baseUrl:cfg.baseUrl,mode:'v2',timeoutMs:cfg.timeoutMs}
    const body={cfg:config,voice:cfg.engine==='edge'?{textLang:voice.textLang}:voice,text}
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)))
    const url=prefix+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
    const preview=group==='preview'||group==='test-char'
    const cached=!preview&&!!(await read(url).catch(()=>undefined))
    signal.throwIfAborted()
    if(!cached){
      const response=await call(body,signal)
      const data=await response.blob()
      if(!data.size||data.size>32*1024*1024||!data.type.startsWith('audio/'))throw Error('服务没有返回有效音频。')
      await write(url,data)
    }
    signal.throwIfAborted()
    const buf=await audioBus.preload(url)
    if(!buf)throw Error('语音解码失败，请重试。')
    signal.throwIfAborted()
    return {ok:true as const,url,duration:buf.duration,text,ms:Math.round(performance.now()-now),cached}
  }catch(e:any){
    return {ok:false as const,error:c.signal.aborted?'已停止':e.name==='TimeoutError'?'语音合成超时，请检查连接。':e.message||'语音合成失败'}
  }finally{
    pending.delete(c)
    if(started)busy--
    wakeups.splice(0).forEach(wake=>wake())
  }
}
function cancelGroup(group?:string){
  if(!group)revision++
  for(const [c,name] of pending)if(!group||name===group)c.abort()
}
export function silence(){cancelGroup();audioBus.stop()}
const subscribe=()=>()=>{}
export const speech={
  get revision(){return revision},
  synth,cancelGroup,onStreamStart:subscribe,onPcm:subscribe,onStreamClip:subscribe,onStreamEnd:subscribe,
  async probe(cfg:TTSConfig){
    if(cfg.engine==='edge')return {ok:true,message:'试听将连接 Edge 语音服务。'}
    try{
      const r=await call({probe:true,cfg:{engine:cfg.engine,baseUrl:cfg.baseUrl,mode:'v2'}},AbortSignal.timeout(5000))
      return await r.json()
    }catch(e:any){return {ok:false,message:e.message||'无法连接本机服务。'}}
  },
  async load(url:string){
    if(!url.startsWith(prefix))return fetch(url)
    const blob=await read(url)
    return blob?new Response(blob):new Response(null,{status:404})
  }
}
