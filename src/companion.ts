import {useApp,emotionMotionCandidates} from '../../src/renderer/src/store/app'
import {live2dBus} from '../../src/renderer/src/store/bus'
import {pickStageModel,resolveStage} from '../../src/renderer/src/lib/stageConfig'
import {audioBus} from '../../src/renderer/src/lib/audioBus'
import {speech,silence} from './sound'
import type {FaceParams} from '../../src/renderer/src/live2d/stage'

const app=useApp.getState
const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))
let desktop=false, toggling=false, lastEvent=0, local='', camera=false, openingCamera=false
let lastFrame:FaceParams|null=null,cameraSession=0
const consumers=new Set<(p:FaceParams|null)=>void>()
const options={method:'POST',headers:{'x-yumechat':'desktop','content-type':'application/json'}}
async function send(action:string,state?:object){
  const res=await fetch('/yumechat/desktop',{...options,body:JSON.stringify({action,state}),
    signal:AbortSignal.timeout(action==='open'||action==='camera-open'?51000:8000)})
  if(!res.ok){
    const reason=await res.text()
    throw Error(reason&&reason.length<120&&!reason.includes('<')?reason:'请检查桌面组件和系统权限。')
  }
  return res.json()
}
function setLive(patch:Record<string,unknown>){return app().patchSettings({live2d:patch as any})}
function snapshot(){
  const state=app(),l=state.settings.live2d, cfg=resolveStage(state.activeCharacter(),l)
  const current=pickStageModel(state.models,cfg.modelId)
  if(!current)return null
  const model={...current,thumbnail:''}
  return {model,theme:state.settings.ui.theme,config:{
    mouthParam:cfg.mouthParam,lipSyncEnabled:l.lipSyncEnabled,trackMode:l.trackMode,
    trackStrength:l.trackStrength,autoBlink:l.autoBlink,breathing:l.breathing,
    idleMotionGroup:cfg.idleMotionGroup,locked:l.petLocked
  },tapBehavior:l.tapMotionEnabled?cfg.tapBehavior:'off',bindings:cfg.bindings,rotation:l.rotation,
    bubbleEnabled:l.bubbleEnabled,bubblePosition:l.bubblePosition,opacity:l.petOpacity,
    topmost:l.petLayer==='top',clickThrough:l.petClickThrough,scale:l.petScale,
    width:l.petWinW,height:l.petWinH}
}
async function transfer(id:string){
  if(!id.startsWith('local-')){local='';return}
  if(local===id)return
  const files:File[]=await (window.yuki.models as any).source(id)
  let index=0
  const upload=async()=>{
    while(index<files.length){
      const file=files[index++]
      const path=[id,...file.name.split('/')].map(encodeURIComponent).join('/')
      const response=await fetch('/yumechat/desktop/upload/'+path,{method:'POST',headers:{'x-yumechat':'desktop'},body:file})
      if(!response.ok)throw Error('无法同步自定义模型。请检查大小及模型文件。')
    }
  }
  await Promise.all([upload(),upload(),upload()])
  local=id
}
let updating=false,dirty=false,previous=''
async function sync(){
  if(!desktop)return
  dirty=true
  if(updating)return
  updating=true
  try{
    while(dirty&&desktop){
      dirty=false
      const state=snapshot()
      if(!state){await enable(false);break}
      const fingerprint=JSON.stringify(state)
      if(previous===fingerprint)continue
      await transfer(state.model.id)
      if(!desktop)break
      await send('update',state)
      previous=fingerprint
    }
  }catch(e:any){app().toast(e.message,'err')}
  finally{updating=false}
}
async function onEvent(ev:any){
  if(!ev||ev.id===lastEvent)return
  lastEvent=ev.id
  if(ev.action==='error')app().toast(ev.message||'桌面模型加载失败，请更换模型。','err')
  if(ev.action==='stopVoice')silence()
  if(ev.action==='tapChat'&&!app().generating)void app().spontaneous('tap')
  if(ev.action==='speakLine'&&typeof ev.value==='string'){
    const st=app(),text=ev.value.slice(0,500)
    live2dBus.emit({type:'say',name:st.activeCharacter().name,text})
    if(st.settings.tts.enabled){
      const r=await speech.synth({text,cfg:st.settings.tts,voice:st.voiceFor(st.activeCharacter()),seq:0,group:'tap'})
      if(r.ok)void audioBus.playSfx(r.url)
      else st.toast(r.error,'err')
    }
  }
}
let generation=0
async function poll(ticket:number){
  let misses=0
  while(desktop&&ticket===generation){
    await wait(700)
    if(!desktop||ticket!==generation)break
    try{
      const status=await send('status')
      if(!desktop||ticket!==generation||updating)continue
      misses=0
      void onEvent(status.event)
      if(!status.open){desktop=false;local='';await setLive({petEnabled:false});break}
      const l=app().settings.live2d
      if(status.topmost!==(l.petLayer==='top')||status.clickThrough!==l.petClickThrough||
         status.width!==l.petWinW||status.height!==l.petWinH){
        await setLive({petLayer:status.topmost?'top':'desktop',petClickThrough:status.clickThrough,petWinW:status.width,petWinH:status.height})
      }
    }catch{if(++misses>=5){app().toast('桌面角色连接中断。','err');await enable(false);break}}
  }
}
async function enable(on:boolean){
  if(toggling)return
  toggling=true
  try{
    generation++
    if(on){
      const state=snapshot()
      if(!state)throw Error('请先在模型库中选择角色模型。')
      app().toast('正在打开桌面角色…','info')
      await transfer(state.model.id)
      const result=await send('open',state)
      if(!result.open)throw Error('未能启动桌面角色。')
      previous=JSON.stringify(state)
      desktop=true
      lastEvent=0
      void poll(generation)
    }else{
      desktop=false;local=''
      await send('close')
    }
    await setLive({petEnabled:on})
    app().toast(on?'桌面角色已开启，可拖动或用滚轮缩放。':'桌面角色已关闭。','ok')
  }catch(e:any){
    desktop=false;local=''
    await setLive({petEnabled:false})
    app().toast(e.message||'无法打开桌面角色。','err')
  }finally{toggling=false}
}
let sending=false,latest:number|undefined
async function mouth(v:number){
  if(!desktop)return
  latest=v
  if(sending)return
  sending=true
  try{
    while(desktop&&latest!==undefined){
      const value=latest
      latest=undefined
      await send('update',{mouth:value})
    }
  }catch{}finally{sending=false}
}
function receive(p:FaceParams|null){
  lastFrame=p
  consumers.forEach(c=>c(p))
}
async function toggleCamera(on:boolean){
  if(openingCamera)return
  openingCamera=true
  try{
    if(on){
      const result=await send('camera-open',{mirror:app().settings.live2d.faceMirror,theme:app().settings.ui.theme})
      if(!result.open)throw Error('面捕窗口未能启动。')
      camera=true
      await setLive({trackMode:'face'})
      void frames(++cameraSession)
    }else{
      camera=false
      cameraSession++
      receive(null)
      await send('camera-close')
      if(app().settings.live2d.trackMode==='face')await setLive({trackMode:'mouse'})
    }
  }catch(e:any){
    camera=false
    receive(null)
    void send('camera-close').catch(()=>{})
    app().toast(e.message,'err')
  }finally{openingCamera=false}
}
async function frames(ticket:number){
  let seq=-1
  while(camera&&ticket===cameraSession){
    try{
      const data=await send('camera-frame',{seq})
      if(!camera||ticket!==cameraSession)return
      if(!data.open)break
      seq=data.seq
      receive(data.face)
      await wait(20)
    }catch{break}
  }
  if(camera&&ticket===cameraSession){
    camera=false
    receive(null)
    await setLive({trackMode:'mouse'})
    void send('camera-close').catch(()=>{})
  }
}
export const faceFeed={
  add(consumer:{onFrame:(p:FaceParams|null)=>void}){
    consumers.add(consumer.onFrame)
    consumer.onFrame(lastFrame)
    return ()=>consumers.delete(consumer.onFrame)
  },videoEl:null
}
export const pet={
  enable,toggleCamera,pushLipSync:(v:number)=>void mouth(v),
  toPet(){},pushFace(){},onFromPet:()=>()=>{}
}
export function bindCompanion(){
  let first=true
  useApp.subscribe((s,old)=>{
    if(!s.ready)return
    const l=s.settings.live2d
    if(first){first=false;if(l.petEnabled)void enable(true)}
    if(camera&&l.trackMode!=='face')void toggleCamera(false)
    if(camera&&(l.faceMirror!==old.settings.live2d.faceMirror||s.settings.ui.theme!==old.settings.ui.theme))void send('camera-update',{mirror:l.faceMirror,theme:s.settings.ui.theme}).catch(()=>{})
    if(desktop&&(s.settings!==old.settings||s.models!==old.models||s.characters!==old.characters||s.sessionId!==old.sessionId||s.groupSpeaker!==old.groupSpeaker))void sync()
  })
  live2dBus.on(cmd=>{
    if(!desktop)return
    let state
    if(cmd.type==='say')state={say:{name:cmd.name,text:cmd.text}}
    if(cmd.type==='motion'&&cmd.group)state={motion:[cmd.group]}
    if(cmd.type==='emotion'&&cmd.emotion)state={motion:emotionMotionCandidates(cmd.emotion)}
    if(cmd.type==='expression'&&cmd.name)state={expression:cmd.name}
    if(state)void send('update',state).catch(()=>{})
  })
  window.addEventListener('pagehide',()=>{
    if(camera||openingCamera)void fetch('/yumechat/desktop',{...options,keepalive:true,body:JSON.stringify({action:'camera-close'})}).catch(()=>{})
  })
}
