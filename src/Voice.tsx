import React,{useEffect,useRef,useState} from 'react'
import {useApp} from '../../src/renderer/src/store/app'
import {audioBus} from '../../src/renderer/src/lib/audioBus'
import {live2dBus} from '../../src/renderer/src/store/bus'
import type {TTSConfig,VoicePreset,Live2DSettings} from '../../src/shared/types'
import Icon from '../../src/renderer/src/components/Icon'
import {speech,silence} from './sound'
import {pet} from './companion'

const state=useApp.getState
function patch(change:any){void state().patchSettings(change).catch(()=>state().toast('设置未能保存，请检查可用空间。','err'))}
const setTTS=(tts:Partial<TTSConfig>)=>patch({tts})
const live=(live2d:Partial<Live2DSettings>)=>patch({live2d})
const languages=[['zh','中文'],['ja','日本語'],['en','English']]
const voices=[
  ['zh-CN-XiaoxiaoNeural','晓晓 · 女声'],['zh-CN-YunxiNeural','云希 · 男声'],['zh-CN-XiaoyiNeural','晓伊 · 女声'],['zh-CN-YunjianNeural','云健 · 男声'],
  ['ja-JP-NanamiNeural','七海 · 女声'],['ja-JP-KeitaNeural','圭太 · 男声'],
  ['en-US-AriaNeural','Aria · 女声'],['en-US-GuyNeural','Guy · 男声'],['en-US-JennyNeural','Jenny · 女声'],['en-GB-RyanNeural','Ryan · 男声']
]
const samples:Record<string,string>={zh:'下午好，窗边的花开了。要一起去看看吗？',ja:'こんにちは。窓辺の花が咲いたよ。一緒に見に行こうか。',en:'Good afternoon. The flowers have opened by the window. Shall we go and see them?'}

function Capture(){
  const l=useApp(s=>s.settings.live2d)
  const on=l.trackMode==='face'
  const [busy,working]=useState(false)
  return <section className="yp-card">
    <h2><Icon name="camera" size={17}/>摄像头面捕</h2>
    <div className="yp-pair">
      <Switch name="面部追踪" disabled={busy} on={on} set={async v=>{working(true);try{await pet.toggleCamera(v)}finally{working(false)}}}/>
      <Switch name="镜像动作" on={l.faceMirror} set={faceMirror=>live({faceMirror})}/>
    </div>
    <p>{busy?'正在准备面捕窗口…':on?'在面捕小窗里点击「开始」授权摄像头。关闭小窗就会停止采集。':'独立小窗处理视频，仅在本机传递表情数值。首次使用会自动准备面捕模型。'}</p>
    <Range name="追踪强度" min={0} max={2} value={l.trackStrength} set={trackStrength=>live({trackStrength})}/>
  </section>
}
function Switch({name,on,set,disabled=false}:{name:string;on:boolean;set:(v:boolean)=>void;disabled?:boolean}){
  return <button className="yp-toggle" role="switch" aria-checked={on} disabled={disabled} onClick={()=>set(!on)}>{name}<i/></button>
}
function Range({name,value,min,max,step=.01,set,format}:{name:string;value:number;min:number;max:number;step?:number;set:(v:number)=>void;format?:(v:number)=>string}){
  const [edit,setEdit]=useState<number|null>(null)
  const timer=useRef<number>()
  const dirty=useRef<number|null>(null)
  function commit(){
    clearTimeout(timer.current)
    if(dirty.current!==null){set(dirty.current);dirty.current=null;setEdit(null)}
  }
  useEffect(()=>()=>clearTimeout(timer.current),[])
  const v=edit??value, label=format?format(v):Math.round(v*100)+'%'
  return <label className="yp-slider"><span>{name}<output>{label}</output></span>
    <input type="range" aria-label={name} aria-valuetext={label} min={min} max={max} step={step} value={v}
      style={{'--pct':((v-min)/(max-min)*100)+'%'} as React.CSSProperties}
      onChange={e=>{setEdit(dirty.current=e.target.valueAsNumber);clearTimeout(timer.current);timer.current=window.setTimeout(commit,120)}}
      onBlur={commit} onPointerUp={commit} onKeyUp={commit}/>
  </label>
}
function Field({name,value,save,hint}:{name:string;value:string;save:(v:string)=>void;hint:string}){
  const [edit,change]=useState(value)
  useEffect(()=>change(value),[value])
  return <label className="ym-field">{name}<input className="input" type="text" spellCheck={false} placeholder={hint} value={edit}
    onChange={e=>change(e.target.value)} onBlur={()=>{if(value!==edit)save(edit.trim())}}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>
}
function Select({name,value,options,save}:{name:string;value:string;options:string[][];save:(v:string)=>void}){
  return <label className="ym-field">{name}<select className="select" aria-label={name} value={value} onChange={e=>save(e.currentTarget.value)}>
    {options.map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
}
function Signal(){
  const bar=useRef<HTMLDivElement>(null)
  useEffect(()=>audioBus.onMouth.on(n=>{
    if(bar.current)bar.current.style.setProperty('--level',String(Math.min(1,n)))
  }),[])
  return <div ref={bar} className="ym-signal" aria-hidden="true">
    {[5,13,8,16,20,11,25,13,21,9,17,5,9,19,26,16,8,15,23,12,19,7,16,9,5].map((v,i)=><i key={i} style={{height:v+'px'}}/>)}
  </div>
}
function Lip(){
  const l=useApp(s=>s.settings.live2d),params=useApp(s=>s.stageParams)
  const ch=useApp(s=>s.activeCharacter())
  const param=ch.stage?.mouthParam||l.mouthParam||'auto'
  return <section className="yp-card">
    <h2><Icon name="spark" size={17}/>嘴型同步<Signal/></h2>
    <div className="yp-pair">
      <Switch name="跟随声音" on={l.lipSyncEnabled} set={lipSyncEnabled=>live({lipSyncEnabled})}/>
      <Switch name="表情动作" on={l.autoMotionEnabled} set={autoMotionEnabled=>live({autoMotionEnabled})}/>
    </div>
    <p>对话舞台和桌面角色共用声音分析。试听时可观察上方波形。</p>
    <div className="yp-pair">
      <Range name="嘴型强度" min={.2} max={4} value={l.mouthGain} set={mouthGain=>live({mouthGain})}/>
      <Range name="平滑度" min={0} max={.95} value={l.mouthSmooth} set={mouthSmooth=>live({mouthSmooth})}/>
      <Range name="最大开合" min={.1} max={1.5} value={l.mouthMax} set={mouthMax=>live({mouthMax})}/>
      <Range name="静音阈值" min={0} max={.15} step={.005} format={n=>n.toFixed(3)} value={l.mouthThreshold} set={mouthThreshold=>live({mouthThreshold})}/>
    </div>
    <Select name="嘴部参数" value={param} options={[['auto','自动识别'],...Array.from(new Set([...params,param])).filter(x=>x!=='auto').map(x=>[x,x])]}
      save={mouthParam=>{
        if(ch.stage?.mouthParam)void state().upsertCharacter({...ch,stage:{...ch.stage,mouthParam}})
        else live({mouthParam})
      }}/>
  </section>
}
export function Voice(){
  const t=useApp(s=>s.settings.tts)
  const voice=useApp(s=>s.settings.voices[0])
  const edge=t.engine==='edge'
  const language=edge?t.edgeVoice.slice(0,2):voice.textLang
  const [sample,write]=useState(samples[language]||samples.zh)
  const [message,report]=useState('')
  const [loading,load]=useState(false)
  const [playing,play]=useState(false)
  const ticket=useRef(0)
  const saveVoice=(change:Partial<VoicePreset>)=>{
    const voices=state().settings.voices.slice()
    voices[0]={...voices[0],...change}
    patch({voices})
  }
  useEffect(()=>{write(samples[language]||samples.zh);report('')},[language,edge])
  useEffect(()=>audioBus.onState.on(s=>play(s.messageId==='preview'&&s.playing)),[])
  async function preview(probe=false){
    const id=++ticket.current
    silence()
    if(loading||playing){load(false);report('');return}
    load(true);report(probe?'正在检测本机端口…':'正在合成…')
    try{
      if(probe){
        const test=await speech.probe(t)
        if(ticket.current===id)report(test.message)
        return
      }
      const r=await speech.synth({cfg:t,voice,group:'preview',seq:0,text:sample})
      if(ticket.current!==id)return
      if(!r.ok){report(r.error);return}
      report('合成完成 · '+r.duration.toFixed(1)+' 秒')
      live2dBus.emit({type:'say',text:sample,name:state().activeCharacter().name})
      await audioBus.play('preview',[r])
    }finally{if(ticket.current===id)load(false)}
  }
  return <>
    <div className="yp-column">
      <section className="yp-card">
        <h2><Icon name="volume" size={17}/>语音合成</h2>
        <div className="yp-pair">
          <Switch name="开启语音" on={t.enabled} set={enabled=>{if(!enabled)silence();setTTS({enabled})}}/>
          <Switch name="自动朗读回复" on={t.autoPlay} set={autoPlay=>setTTS({autoPlay})}/>
        </div>
        <div className="ym-segments" role="group" aria-label="选择语音引擎">{[['edge','Edge 在线'],['gpt-sovits','GPT-SoVITS 本机']].map(([id,label])=>
          <button key={id} aria-pressed={t.engine===id} onClick={()=>{silence();setTTS({engine:id as TTSConfig['engine']})}}>{label}</button>)}</div>
        {edge?<><div className="yp-pair">
          <Select name="朗读语言" value={language} options={languages} save={lang=>setTTS({edgeVoice:voices.find(x=>x[0].startsWith(lang))![0]})}/>
          <Select name="Edge 音色" value={t.edgeVoice} options={voices.filter(v=>v[0].startsWith(language))} save={edgeVoice=>setTTS({edgeVoice})}/>
        </div><div className="yp-pair">
          <Range name="合成语速" value={t.edgeRate} min={-50} max={80} step={1} format={v=>(v>0?'+':'')+v+'%'} set={edgeRate=>setTTS({edgeRate})}/>
          <Range name="音调" value={t.edgePitch} min={-40} max={40} step={1} format={v=>v+' Hz'} set={edgePitch=>setTTS({edgePitch})}/>
        </div><p>朗读文字会发送到微软语音服务。发生临时连接错误时自动重连。语言选择影响发音，不翻译原文。</p></>:<>
          <Field name="API v2 本机地址" value={t.baseUrl} hint="http://127.0.0.1:9880" save={baseUrl=>setTTS({baseUrl})}/>
          <Field name="参考音频路径" hint="粘贴 3–10 秒干净人声的完整路径" value={voice.referWavPath} save={v=>saveVoice({referWavPath:v.replace(/^"|"$/g,'')})}/>
          <Field name="参考音频原文" value={voice.promptText} hint="填写录音中说的内容" save={promptText=>saveVoice({promptText})}/>
          <div className="yp-pair">
            <Select name="参考语种" value={voice.promptLang} options={languages} save={promptLang=>saveVoice({promptLang})}/>
            <Select name="合成语种" value={voice.textLang} options={[...languages,['auto','自动']]} save={textLang=>saveVoice({textLang})}/>
          </div>
          <Range name="合成语速" min={.5} max={1.8} value={voice.speed} set={speed=>saveVoice({speed})}/>
          <p>先启动本机 GPT-SoVITS 的 api_v2.py。全局试听使用上面的参考音频，角色编辑器可以为单个角色单独指定音色。</p>
        </>}
        <textarea aria-label="试听文字" className="input ym-sample" rows={2} maxLength={500} value={sample} onChange={e=>write(e.target.value)}/>
        <div className="ym-audition">{!edge&&<button className="btn sm" onClick={()=>preview(true)} disabled={loading||playing}>检测连接</button>}
          <button className="btn primary" onClick={()=>preview()} disabled={!sample.trim()}><Icon name={playing||loading?'stop':'play'} size={14}/>{playing||loading?'停止':'试听'}</button>
          <span role="status">{message}</span>
        </div>
      </section>
    </div>
    <div className="yp-column"><Lip/>
      <section className="yp-card"><h2><Icon name="play" size={16}/>播放</h2>
        <div className="yp-pair">
          <Range name="音量" min={0} max={1} value={t.volume} set={volume=>setTTS({volume})}/>
          <Range name="播放速度" min={.5} max={2} value={t.playbackRate} set={playbackRate=>setTTS({playbackRate})}/>
          <Switch name="跳过动作描写" on={t.skipActions} set={skipActions=>setTTS({skipActions})}/>
          <Switch name="跳过括号内容" on={t.skipParentheses} set={skipParentheses=>setTTS({skipParentheses})}/>
        </div>
      </section>
    </div>
  </>
}
export function DesktopSettings(){
  const l=useApp(s=>s.settings.live2d)
  const [busy,start]=useState(false)
  return <div className="yp-column">
    <section className="yp-card">
      <h2><Icon name="desktop" size={18}/>桌面角色</h2>
      <div className="yp-pair">
        <Switch name="显示在桌面" on={l.petEnabled} disabled={busy} set={async on=>{start(true);try{await pet.enable(on)}finally{start(false)}}}/>
        <Switch name="窗口置顶" on={l.petLayer==='top'} set={v=>live({petLayer:v?'top':'desktop'})}/>
        <Switch name="鼠标穿透" on={l.petClickThrough} set={petClickThrough=>live({petClickThrough})}/>
        <Switch name="锁定位置" on={l.petLocked} set={petLocked=>live({petLocked})}/>
      </div>
      <p>{busy?'正在准备透明窗口…':l.petClickThrough?'鼠标会直接穿过角色。关闭此开关后可再次拖动。':'拖动角色调整位置，滚轮改变窗口大小。可同时显示在软件和桌面。'}</p>
      <div className="yp-pair">
        <Range name="桌面模型大小" min={.35} max={1.35} value={l.petScale} set={petScale=>live({petScale})}/>
        <Range name="不透明度" min={.25} max={1} value={l.petOpacity} set={petOpacity=>live({petOpacity})}/>
      </div>
    </section>
    <Capture/>
  </div>
}
