import {FaceTracker} from '../../src/renderer/src/live2d/faceTracker'
const bridge=(window as any).yumeDesktop
const el=(id:string)=>document.getElementById(id)!
const start=el('start') as HTMLButtonElement
const hint=el('hint'),status=el('status')
let actor:FaceTracker|undefined,track:MediaStream|undefined,ticket=0
let mirror=bridge?.getState().mirror!==false
let loaded=false
const setMirror=()=>{
  actor?.setMirror(mirror)
  if(actor?.videoEl)actor.videoEl.style.transform=mirror?'scaleX(-1)':'none'
}
let last=0
function stop(){
  ticket++
  track?.getTracks().forEach(t=>t.stop())
  track=undefined
  actor?.stop()
  actor=undefined
  el('feed').querySelector('video')?.remove()
  bridge.control({action:'face',value:null})
  document.querySelector('main')?.classList.remove('live')
  status.textContent='摄像头已关闭'
  start.disabled=false;start.textContent='开始'
}
async function warm(){
  start.disabled=true
  try{
    const r=await fetch('/yumechat/runtime/mediapipe/face_landmarker.task')
    if(!r.ok||!(await r.arrayBuffer()).byteLength)throw Error()
    loaded=true
    hint.textContent='视频仅在本机处理。点击开始后将请求摄像头权限，不录音、不保存画面。'
    start.textContent='开始'
  }catch{
    hint.textContent='面捕模型未就绪。请检查网络，再点重试。'
    start.textContent='重试'
  }finally{start.disabled=false}
}
async function run(){
  if(!loaded)return warm()
  if(actor||track){stop();return}
  const id=++ticket
  start.disabled=true
  status.textContent='等待系统授权…'
  try{
    if(!navigator.mediaDevices)throw Error()
    const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}},audio:false})
    if(ticket!==id){stream.getTracks().forEach(t=>t.stop());return}
    track=stream
    stream.getVideoTracks()[0].addEventListener('ended',()=>{if(ticket===id)stop()},{once:true})
    actor=new FaceTracker({mirror,onStatus:s=>{status.textContent=s},onError:()=>{
      stop();hint.textContent='无法启动追踪，请检查摄像头和 WebView2。'
    },onFrame:value=>{
      if(!value||ticket!==id||performance.now()-last<38)return
      last=performance.now()
      bridge.control({action:'face',value})
    }})
    start.disabled=false;start.textContent='停止'
    if(!await actor.start(stream)||ticket!==id)return
    document.querySelector('main')?.classList.add('live')
    if(actor.videoEl)el('feed').append(actor.videoEl)
    setMirror()
    status.textContent='本地面捕中'
  }catch{
    if(ticket===id){stop();hint.textContent='无法使用摄像头。请检查 Windows 相机隐私权限、设备连接或其他程序是否占用。'}
  }
}
if(bridge){
  document.documentElement.dataset.theme=bridge.getState().theme||'greenhouse'
  bridge.onState((s:any)=>{document.documentElement.dataset.theme=s.theme||'greenhouse';mirror=s.mirror!==false;setMirror()})
  document.querySelector('header')!.onpointerdown=e=>{if(!(e.target as HTMLElement).closest('button'))bridge.control({action:'drag'})}
  el('exit').onclick=()=>{stop();bridge.control({action:'close'})}
  start.onclick=run
  window.addEventListener('pagehide',stop)
  void warm()
}
