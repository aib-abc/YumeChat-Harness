import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import TitleBarView from '../../src/renderer/src/components/TitleBarView'
import Icon from '../../src/renderer/src/components/Icon'
import {useApp} from '../../src/renderer/src/store/app'

function findHost(){
  try {
    if(parent!==window && parent.document.querySelector('#yumechat-workspace iframe')===window.frameElement)
      return parent.document.getElementById('yumechat-navigation')?.shadowRoot
  } catch { /* Standalone preview or cross-origin embedding. */ }
  return null
}

export default function Nav(){
  const tab=useApp(s=>s.tab),settings=useApp(s=>s.settings),generating=useApp(s=>s.generating)
  const show=useApp(s=>s.stagePanelOpen)
  const [host]=useState(findHost)
  const [open,setOpen]=useState(false)
  const [pane,setPane]=useState<'sessions'|'stage'|null>(null)
  const menu=useRef<HTMLButtonElement>(null)
  const {theme,motion}=settings.ui
  const immersive=tab==='chat'&&settings.live2d.showInApp&&show&&settings.ui.immersive
  const sidebar=tab==='chat'&&!immersive&&settings.ui.showSidebar!==false
  const stage=(tab==='chat'||tab==='teach')&&!immersive&&settings.live2d.showInApp&&show
  useEffect(()=>{setPane(null)},[tab,sidebar,stage,settings.activeSessionId,settings.activeCharacterId])
  useEffect(()=>{
    if(!host||!pane)return
    const close=()=>setPane(null)
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close()}
    parent.addEventListener('resize',close)
    parent.addEventListener('keydown',escape)
    window.addEventListener('keydown',escape)
    return ()=>{
      parent.removeEventListener('resize',close)
      parent.removeEventListener('keydown',escape)
      window.removeEventListener('keydown',escape)
    }
  },[host,pane])
  useLayoutEffect(()=>{
    if(parent!==window)parent.postMessage({type:'yumechat/ready',theme,motion:motion!==false},location.origin)
  },[theme,motion])
  useEffect(()=>{
    if(!host||!open)return
    const close=()=>setOpen(false)
    const dismiss=(e:Event)=>{if(!e.composedPath().includes(host.host))close()}
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){close();menu.current?.focus()}}
    parent.addEventListener('pointerdown',dismiss,true)
    parent.addEventListener('keydown',escape)
    parent.addEventListener('resize',close)
    window.addEventListener('pointerdown',close,true)
    window.addEventListener('message',closeVisible)
    function closeVisible(e:MessageEvent){
      if(e.source===parent&&e.data?.type==='yumechat/visible')close()
    }
    return ()=>{
      parent.removeEventListener('pointerdown',dismiss,true)
      parent.removeEventListener('keydown',escape)
      parent.removeEventListener('resize',close)
      window.removeEventListener('pointerdown',close,true)
      window.removeEventListener('message',closeVisible)
    }
  },[host,open])
  const bar=<TitleBarView state={{...settings.ui,tab,generating,showInApp:settings.live2d.showInApp&&show,
    ttsEnabled:settings.tts.enabled,ttsOnline:useApp(s=>s.ttsOnline),petOn:settings.live2d.petEnabled,streamOn:false,lastLatency:0,immersive:!!settings.ui.immersive}}
    max={false} action={item=>{
      setOpen(false)
      setPane(null)
      const state=useApp.getState()
      if(item==='immersive')void state.patchSettings({ui:{...settings.ui,immersive:!settings.ui.immersive}})
      else if(item!=='close'&&item!=='minimize'&&item!=='maximize')state.setTab(item)
      if(host)window.focus()
    }}/>
  if(!host)return bar
  return <>
    <button type="button" className="ym-pane-shade" data-pane={pane||''}
      aria-label="关闭侧栏" onClick={()=>setPane(null)}/>
    {createPortal(
    <nav aria-label="YumeChat 工作台" className="ym-nav" data-open={open} data-theme={theme}
      data-motion={motion!==false} data-busy={generating}>
      <button ref={menu} className="ym-menu" type="button" aria-expanded={open} aria-controls="ym-options"
        aria-label="工作台导航" title="工作台导航" onClick={()=>{setPane(null);setOpen(!open)}}>
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M2 4h12M2 8h12M2 12h12"/>
        </svg>
        <span>导航</span>
      </button>
      <div id="ym-options">{bar}</div>
      {sidebar&&<button className="ym-sessions" title="角色与会话" aria-label="角色与会话" aria-expanded={pane==='sessions'}
        onClick={()=>{setOpen(false);setPane(pane==='sessions'?null:'sessions')}}><Icon name="layers" size={15}/></button>}
      {stage&&<button className="ym-stage" title="角色舞台" aria-label="角色舞台" aria-expanded={pane==='stage'}
        onClick={()=>{setOpen(false);setPane(pane==='stage'?null:'stage')}}><Icon name="cube" size={15}/></button>}
    </nav>,host)}
  </>
}
