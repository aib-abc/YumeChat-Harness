import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Live2DStage} from '../../src/renderer/src/live2d/stage'
import Live2DBubble from '../../src/renderer/src/components/Live2DBubble'
import Icon from '../../src/renderer/src/components/Icon'
import {live2dBus} from '../../src/renderer/src/store/bus'
import './desktop.css'

const api=(window as any).yumeDesktop
const command=(action:string,args={})=>api.control({action,...args})
const zoom=(factor:number)=>{
  const width=Math.round(Math.min(960,Math.max(216,innerWidth*factor)))
  command('resize',{width,height:Math.round(width*1.44)})
}
function Desktop(){
  const host=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null)
  const stage=useRef<Live2DStage|null>(null)
  const [cfg,set]=useState(()=>api.getState()||{})
  const [note,update]=useState('载入角色…')
  useEffect(()=>{
    const actor=stage.current=new Live2DStage()
    let last='', expiry=0, reset=0, data:any={},active=true
    const error=()=>{
      if(!active)return
      update('模型载入失败，请在工作台重新选择。')
      command('error')
    }
    function apply(state:any,patch:any=state){
      if(!state||!patch||!active)return
      if('face' in patch){actor.setFace(patch.face||null);clearTimeout(expiry);expiry=window.setTimeout(()=>actor.setFace(null),350)}
      if('mouth' in patch){
        actor.setMouth(Math.max(0,Math.min(1.8,Number(patch.mouth)||0)))
        clearTimeout(reset)
        if(patch.mouth)reset=window.setTimeout(()=>actor.setMouth(0),240)
      }
      if('say' in patch&&patch.say)live2dBus.emit({type:'say',text:patch.say.text,name:patch.say.name})
      if('motion' in patch&&patch.motion)actor.randomMotionFrom(patch.motion)
      if('expression' in patch&&patch.expression)actor.setExpression(patch.expression)
      if(!('model' in patch||'config' in patch||'topmost' in patch||'clickThrough' in patch||'theme' in patch))return
      data=state
      document.documentElement.dataset.theme=state.theme||'greenhouse'
      set(state)
      // Model 11 is cropped at the knees. Anchor its visible lower edge to the window.
      const cropped=state.model?.id==='11'
      const scale=(state.scale||1)*(cropped?1.33:1)
      const config={...state.config,userScale:scale,offsetX:.5,offsetY:cropped?1-.466*scale:(state.bubbleEnabled ? .515 : .49),
        interactive:true,externalTransform:true,fitMode:'contain' as const,opacity:1}
      if(state.model&&last!==state.model.id){
        last=state.model.id
        update('载入 '+state.model.name+'…')
        void actor.load(state.model,config).catch(error)
      }else actor.applyConfig(config)
      actor.setRotation(state.rotation||0)
    }
    let off:(()=>void)|undefined
    let start:{x:number,y:number}|undefined
    function pressed(e:PointerEvent){
      if(e.button===0)start={x:e.clientX,y:e.clientY}
    }
    function moved(e:PointerEvent){
      if(!start||!(e.buttons&1)||data.config?.locked)return
      if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>6){
        start=undefined
        command('drag')
      }
    }
    const el=canvas.current!
    el.addEventListener('pointerdown',pressed)
    el.addEventListener('pointermove',moved)
    void actor.init(el,host.current!,{
      onReady:()=>{
        if(!active)return
        update('')
        command('ready',{modelId:last})
      },
      onError:error,
      onZoomRequest:zoom,
      onHit:areas=>{
        const mode=data.tapBehavior
        if(!mode||mode==='off')return
        const area=areas[0]||'Body'
        const binding=data.bindings?.find((b:any)=>b.hitArea.toLowerCase()===area.toLowerCase())
        if(binding?.motionGroup)actor.playMotion(binding.motionGroup)
        else actor.randomMotionFrom(/head|face/i.test(area)?['TapHead','tap_head','Tap','Idle']:['TapBody','tap_body','Tap','Idle'])
        if(binding?.expression)actor.setExpression(binding.expression)
        if(mode==='chat')command('tapChat')
        else if(mode==='voice'&&binding?.line)command('speakLine',{value:binding.line})
      }
    }).then(()=>{
      if(!active)return
      off=api.onState(apply)
      apply(api.getState())
    }).catch(error)
    return ()=>{active=false;off?.();clearTimeout(expiry);clearTimeout(reset);actor.destroy();el.removeEventListener('pointerdown',pressed);el.removeEventListener('pointermove',moved)}
  },[])
  return <div id="avatar" ref={host}>
    <canvas ref={canvas}/>
    {note&&<div className="pet-note" role="status">{note}</div>}
    {cfg.bubbleEnabled&&<Live2DBubble stage={stage} position={cfg.bubblePosition}/>}
    <div className="pet-controls">
      <button className="grip" title="拖动角色" onPointerDown={()=>command('drag')}><Icon name="drag" size={15}/></button>
      <button title="缩小" onClick={()=>zoom(.9)}><Icon name="zoomOut" size={15}/></button>
      <button title="放大" onClick={()=>zoom(1.1)}><Icon name="zoomIn" size={15}/></button>
      <button title="保持置顶" aria-pressed={!!cfg.topmost} onClick={()=>command('topmost',{value:!cfg.topmost})}><Icon name="pin" size={15}/></button>
      <button title="停止朗读" onClick={()=>command('stopVoice')}><Icon name="stop" size={14}/></button>
      <button title="关闭桌面角色" onClick={()=>command('close')}><Icon name="close" size={15}/></button>
    </div>
  </div>
}
if(api)createRoot(document.getElementById('root')!).render(<Desktop/>)
