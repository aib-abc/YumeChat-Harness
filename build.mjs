import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {dirname,join,resolve,relative,basename} from 'node:path'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
const here=dirname(fileURLToPath(import.meta.url))
const root=resolve(process.env.YUMECHAT_SOURCE||join(here,'..'))
const require=createRequire(join(root,'package.json'))
const out=join(here,'web')
await mkdir(out,{recursive:true})
if(!process.argv.includes('--code'))await import('./assets.mjs')
const esbuild=require('esbuild'), sass=require('sass')
const views={EdgeTitleBar:'Nav',SettingsView:'Settings',TeachingView:'Teaching',SceneLibrary:'Scenes'}
function adapt(name,input){
  let text=input.replaceAll('\r\n','\n').replaceAll('yuki://runtime/','/yumechat/runtime/').replaceAll('yuki://model/','/yumechat/runtime/models/')
  function edit(old,value=''){
    const next=text.replace(old,value)
    if(next===text)throw Error('请检查 YumeChat 2.0.1 源码匹配情况 '+name+' '+old)
    text=next
  }
  switch(name){
    case 'audioBus.ts':
      edit('if (!this.isPlaying) this.stopLoop()', 'if (!this.isPlaying){this.stopLoop();this.setMouth(0)}')
      edit('const res = await fetch(url)','const res = await window.yuki.tts.load(url)')
      edit('if (now - this.petTick > 22)', 'if (v===0 || now - this.petTick > 35)')
      // A hidden workspace may stop receiving animation frames. Sample only while audio plays.
      edit('  private startLoop(): void {','  private petTimer = 0\n  private frameAt=0\n  private startLoop(): void {')
      edit('    const tick = (): void => {','    this.petTimer=window.setInterval(()=>{if(this.pushToPet&&performance.now()-this.frameAt>50)this.tickMouth()},40)\n    const tick = (): void => {\n      this.frameAt=performance.now()')
      edit('  private stopLoop(): void {','  private stopLoop(): void {\n    clearInterval(this.petTimer)')
      edit('if (this.msgId !== messageId || this.mode !== \'clips\') return',
        "if(this.msgId!==messageId)return\n    if(this.mode==='idle'){void this.play(messageId,[clip]);return}\n    if(this.mode!=='clips')return")
      break
    case 'speech.ts':
      // A stopped response can still have queued text deltas. Discard them before synthesis.
      edit('private cancelled = false','private revision=window.yuki.tts.revision\n  private stopped=false\n  private get cancelled(){return this.stopped||this.revision!==window.yuki.tts.revision}')
      edit('this.cancelled = true','this.stopped = true')
      break
    case 'app.ts':
      edit("const group = 'manual-' + id","const revision=window.yuki.tts.revision\n    const group = 'manual-' + id")
      edit('    if (!clips.length) {','    if (revision!==window.yuki.tts.revision)return\n    if (!clips.length) {')
      edit("const group = 'group-' + msg.id","const revision=window.yuki.tts.revision\n  const group = 'group-' + msg.id")
      edit('const r = await window.yuki.tts.synth({ text: segs[i], voice, cfg, seq: i, group })',"$&\n      if(revision!==window.yuki.tts.revision)return")
      edit('if (st.settings.tts.enabled) await speakGroupTurn','if (st.settings.tts.enabled && st.settings.tts.autoPlay) await speakGroupTurn')
      edit("get().toast('语音合成失败，请检查 GPT-SoVITS 服务', 'err')","get().toast('合成失败，请在语音设置中试听或检查连接。', 'err')")
      edit("console.warn('[tts]', msg)","if(msg!=='已停止'&&!reported){reported=true;get().toast(msg,'err')}")
      edit('const useTTS = settings.tts.enabled', 'let reported=false\n  const useTTS = settings.tts.enabled')
      edit('setTab: (t) => set({ tab: t }),',"setTab: (t) => { if(t==='agent')parent.postMessage({type:'yumechat/agent'},location.origin); else set({tab:t}) },")
      break
    case 'faceTracker.ts':
      edit('async start(): Promise<boolean>', 'async start(camera: MediaStream): Promise<boolean>')
      edit("const token = ++this.token","this.stream=camera\n      const token = ++this.token")
      edit(/const stream = await navigator\.mediaDevices\.getUserMedia\(\{[\s\S]*?\n      \}\)/,'const stream=camera')
      edit("delegate: 'GPU'","delegate: 'CPU'")
      edit('ts - this.lastTs < 24','ts - this.lastTs < 37')
      break
    case 'stage.ts':
      edit('this.cfg.lipSyncEnabled && this.mouthTarget <= 0.001','this.cfg.lipSyncEnabled && this.mouthTarget <= 0.001 && performance.now() >= this.mouthHoldUntil')
      edit(/document\.hidden/g,"(document.hidden || document.documentElement.hasAttribute('data-agent'))")
      break
    case 'core.ts':
      edit("const url = '/yumechat/runtime/models/'","if(meta.id.startsWith('local-')&&!window.yumeDesktop)return window.yuki.models.source(meta.id)\n  const url = (meta.id.startsWith('local-')?'/yumechat/local/':'/yumechat/runtime/models/')")
      break
    case 'ChatView.tsx':
      edit("settings.llm.model || '未设置模型'","settings.llm.model==='auto'?'Harness · 自动':settings.llm.model")
      break
    case 'Live2DPanel.tsx':
      edit(/    const next = !l2d.petEnabled[\s\S]*?(?=\n  \})/,"    await window.yuki.pet.enable(!l2d.petEnabled)")
      edit('onChange={(v) => setL2D({ trackMode: v })}',"onChange={v=>v==='face'?window.yuki.pet.toggleCamera(true):setL2D({trackMode:v})}")
      edit(/    const attach = \(\): void => \{[\s\S]*?(?=    \/\/ eslint-disable-next-line react-hooks\/exhaustive-deps\n  \}, \[l2d.trackMode)/,"    return ()=>{off();stage.setFace(null)}\n")
      edit(/<div className="cam-preview".*\/>/,'{l2d.trackMode==="face"&&<button className="btn sm" style={{position:"absolute",bottom:10,right:10,zIndex:6}} onClick={()=>void window.yuki.pet.toggleCamera(false)}>退出面捕</button>}')
      edit(/    const st = useApp.getState\(\)\n    if \(!st.settings.tts.enabled\) return[\s\S]*?(?=\n  \}, \[\]\))/,
        "    const st=useApp.getState()\n    if(st.settings.live2d.bubbleEnabled)live2dBus.emit({type:'say',name:charRef.current?.name,text:line})\n    else st.toast(line,'info')\n    if(st.settings.tts.enabled){const r=await window.yuki.tts.synth({text:line,voice:st.voiceFor(charRef.current),cfg:st.settings.tts,seq:0,group:'tap'}); if(r.ok)void audioBus.playSfx(r.url);else st.toast(r.error,'err')}")
      break
    case 'stageConfig.ts':
      edit('播动作 + 说一句绑定台词（走语音合成，不进对话记录）','播放动作和绑定台词，启用语音后朗读')
      break
    case 'ModelsView.tsx':
      edit('Array.from(e.dataTransfer.files || [])','window.yuki.models.dropItems(e.dataTransfer)')
      edit(/const path = typeof item .+/,'const path = item')
      break
    case 'Composer.tsx':
      edit("import { useAgent } from '../store/agent'")
      edit(/  const agentOn = [\s\S]*?(?=  const \[text, setText\])/)
      edit(/<div className="quick-row">[\s\S]*?(?=<span style=\{\{ flex: 1 \}\} \/>)/,
        '<div className="quick-row"><button className={"chip"+(settings.tts.enabled?" on":"")} aria-pressed={settings.tts.enabled} title={settings.tts.enabled?"关闭语音并停止播放":settings.tts.engine==="edge"?"开启语音，朗读文字将发送给 Edge":"开启本地语音"} onClick={()=>{if(settings.tts.enabled){window.yuki.tts.cancelGroup();audioBus.stop()}void patch({tts:{...settings.tts,enabled:!settings.tts.enabled}})}}><Icon name="volume" size={12}/>语音</button><button className="chip" title="语音与口型设置" onClick={()=>{sessionStorage.setItem("ym-panel","voice");setTab("settings")}}>{settings.tts.engine==="edge"?"Edge":"GPT-SoVITS"}<Icon name="chevronRight" size={12}/></button>{settings.tts.enabled&&<button className="chip" onClick={()=>{window.yuki.tts.cancelGroup();audioBus.stop()}} title="停止朗读"><Icon name="stop" size={12}/>停止</button>}')
      break
    case 'CharacterEditor.tsx':
      edit(/<button\s+className="btn sm ghost"\s+onClick=\{async \(\) => \{\s+const r = await window.yuki.sys.openFile[\s\S]*?<\/button>/)
      edit('绑定音色预设','本地 GPT-SoVITS 音色')
      break
    case 'LessonQuiz.tsx':
      edit('if (!llm.model.trim()', "if (llm.baseUrl!=='harness://local' && (!llm.model.trim()")
      edit('i.test(llm.baseUrl))) {','i.test(llm.baseUrl)))) {')
      break
    case 'StoryboardView.tsx':
      edit('可选。写清外貌与服装能减少换脸、跑形；有参考图时 Harness 引擎会把图一起发给模型。','参考图只保存在本地。请写清人物外貌和服装，生成时将发送文字描述。')
      edit(/import .* from '\.\/SkillManager'/)
      edit(/  const \{ skills \} = useSkills\(\)\n  const storySkills = .+/)
      edit(/  const \[skillOpen, setSkillOpen\].+/)
      edit(/\{skillOpen && <SkillManagerModal.*$/m)
      edit(/<button className="link-btn" onClick=\{\(\) => setSkillOpen\(true\)\}>[\s\S]*?<\/button>/)
      edit(/<details>\s*<summary>\s*<Icon name="puzzle" \/>[\s\S]*?<\/details>/)
      edit(/<label\s+className="tb-sel"\s+title="DeepSeek Harness：[\s\S]*?<\/label>/,
        '<span className="tb-hint">Harness · {settings.llm.model==="auto"?"自动选择":settings.llm.model}</span>')
      break
  }
  return text
}
const plugin={name:'yumechat',setup(build){
  build.onResolve({filter:/^\.\.\/\.\.\/src\//},args=>{
    if(!args.importer.startsWith(join(here,'src')))return
    const base=join(root,args.path.slice(6))
    return {path:[base+'.tsx',base+'.ts',base].find(f=>existsSync(f))}
  })
  build.onResolve({filter:/\/live2d\/faceFeed$/},()=>({path:join(here,'src/companion.ts')}))
  build.onResolve({filter:/^\.\/components\//},args=>{
    if(basename(args.importer)!=='App.tsx')return
    const component=basename(args.path)
    if(component==='AgentView')return {path:'native',namespace:'agent'}
    if(views[component])return {path:join(here,'src',views[component]+'.tsx')}
  })
  build.onLoad({filter:/.*/,namespace:'agent'},()=>({contents:'export default ()=>null'}))
  build.onLoad({filter:/\.(tsx|ts)$/},async({path})=>{
    if(!path.startsWith(join(root,'src','renderer','src')))return
    return {contents:adapt(basename(path),await readFile(path,'utf8')),loader:path.endsWith('tsx')?'tsx':'ts'}
  })
}}
const result=await esbuild.build({absWorkingDir:here,entryPoints:{app:'src/main.tsx',desktop:'src/desktop.tsx',camera:'src/camera.ts'},bundle:true,
  outdir:out,format:'esm',splitting:true,chunkNames:'chunks/[name]-[hash]',platform:'browser',target:'chrome130',
  minify:true,metafile:true,legalComments:'eof',define:{'process.env.NODE_ENV':'"production"'},
  nodePaths:[join(root,'node_modules')],plugins:[plugin]})
const style=sass.compile(join(root,'src/renderer/src/styles/index.scss'),{style:'compressed',logger:sass.Logger.silent})
await writeFile(join(out,'theme.css'),style.css)
await writeFile(join(out,'index.html'),await readFile(join(here,'src/index.html')))
await writeFile(join(out,'desktop.html'),await readFile(join(here,'src/desktop.html')))
await writeFile(join(out,'camera.html'),await readFile(join(here,'src/camera.html')))
const files=['web/index.html','web/desktop.html','web/camera.html','web/theme.css',...Object.keys(result.metafile.outputs).map(x=>relative(here,resolve(here,x)).replaceAll('\\','/'))]
const hashes={}
await mkdir(join(out,'runtime/mediapipe'),{recursive:true})
for(const base of ['vision_wasm_internal','vision_wasm_nosimd_internal'])for(const ext of ['.js','.wasm']){
  const file=base+ext
  const bytes=await readFile(join(root,'node_modules/@mediapipe/tasks-vision/wasm',file))
  const target='web/runtime/mediapipe/'+file
  await writeFile(join(here,target),bytes)
  files.push(target)
}
for(const file of files.sort()){
  const path=join(here,file)
  let bytes=await readFile(path)
  // Some esbuild versions produce an empty shared module for type-only imports.
  if(!bytes.length&&file.endsWith('.js')){
    bytes=Buffer.from('export {};\n')
    await writeFile(path,bytes)
  }
  hashes[file]=createHash('sha256').update(bytes).digest('hex')
}
const assets=JSON.parse(await readFile(join(root,'public-assets.json'),'utf8'))
for(const [key,digest] of Object.entries(assets))if(/^runtime\/(purism|models|lessons|scenes)\//.test(key))hashes['web/'+key]=digest
await writeFile(join(here,'release-files.json'),JSON.stringify(hashes,null,2)+'\n')
console.log('Workspace built.',files.length,'outputs + verified media')
