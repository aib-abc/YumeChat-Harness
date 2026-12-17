import React,{useEffect} from 'react'
import TitleBarView from '../../src/renderer/src/components/TitleBarView'
import {useApp} from '../../src/renderer/src/store/app'
export default function Nav(){
  const tab=useApp(s=>s.tab),settings=useApp(s=>s.settings),generating=useApp(s=>s.generating)
  const show=useApp(s=>s.stagePanelOpen)
  useEffect(()=>{parent.postMessage({type:'yumechat/ready'},location.origin)},[])
  return <TitleBarView state={{...settings.ui,tab,generating,showInApp:settings.live2d.showInApp&&show,
    ttsEnabled:false,ttsOnline:false,petOn:false,streamOn:false,lastLatency:0,immersive:!!settings.ui.immersive}}
    max={false} action={item=>{
      const state=useApp.getState()
      if(item==='immersive')void state.patchSettings({ui:{...settings.ui,immersive:!settings.ui.immersive}})
      else if(item!=='close'&&item!=='minimize'&&item!=='maximize')state.setTab(item)
    }}/>
}
