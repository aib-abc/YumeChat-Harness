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
    case 'app.ts':
      edit('setTab: (t) => set({ tab: t }),',"setTab: (t) => { if(t==='agent')parent.postMessage({type:'yumechat/agent'},location.origin); else set({tab:t}) },")
      break
    case 'stage.ts':
      edit(/document\.hidden/g,"(document.hidden || document.documentElement.hasAttribute('data-agent'))")
      break
    case 'core.ts':
      edit("const url = '/yumechat/runtime/models/'","if(meta.id.startsWith('local-'))return window.yuki.models.source(meta.id)\n  const url = '/yumechat/runtime/models/'")
      break
    case 'ChatView.tsx':
      edit("settings.llm.model || '未设置模型'","settings.llm.model==='auto'?'Harness · 自动':settings.llm.model")
      break
    case 'Live2DPanel.tsx':
      edit(/,\s*\{ value: 'face', label: '', icon: 'camera', title: '[^']+' \}/)
      edit(/    const st = useApp.getState\(\)\n    if \(!st.settings.tts.enabled\) return[\s\S]*?(?=\n  \}, \[\]\))/,
        "    const st=useApp.getState()\n    if(st.settings.live2d.bubbleEnabled)live2dBus.emit({type:'say',name:charRef.current?.name,text:line})\n    else st.toast(line,'info')")
      break
    case 'stageConfig.ts':
      edit('播动作 + 说一句绑定台词（走语音合成，不进对话记录）','播放动作并显示绑定台词')
      break
    case 'ModelsView.tsx':
      edit('Array.from(e.dataTransfer.files || [])','window.yuki.models.dropItems(e.dataTransfer)')
      edit(/const path = typeof item .+/,'const path = item')
      break
    case 'Composer.tsx':
      edit("import { useAgent } from '../store/agent'")
      edit(/  const agentOn = [\s\S]*?(?=  const \[text, setText\])/)
      edit(/<div className="quick-row">[\s\S]*?(?=<span style=\{\{ flex: 1 \}\} \/>)/,
        '<div className="quick-row"><button className="chip" onClick={()=>setTab("agent")}><Icon name="cpu" size={13}/>原生 Agent</button><button className="chip" onClick={()=>setTab("models")}><Icon name="cube" size={13}/>模型库</button>')
      break
    case 'CharacterEditor.tsx':
      edit(/<Field label="绑定音色预设"[\s\S]*?(?=\{\/\* -+ 舞台参数)/,'</div>\n')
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
  build.onResolve({filter:/\/live2d\/faceFeed$/},()=>({path:'no-camera',namespace:'camera'}))
  build.onLoad({filter:/.*/,namespace:'camera'},()=>({contents:'export const faceFeed={add:()=>()=>{},videoEl:null}'}))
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
const result=await esbuild.build({absWorkingDir:here,entryPoints:{app:'src/main.tsx'},bundle:true,
  outdir:out,format:'esm',splitting:true,chunkNames:'chunks/[name]-[hash]',platform:'browser',target:'chrome130',
  minify:true,metafile:true,legalComments:'eof',define:{'process.env.NODE_ENV':'"production"'},
  nodePaths:[join(root,'node_modules')],plugins:[plugin]})
const style=sass.compile(join(root,'src/renderer/src/styles/index.scss'),{style:'compressed',logger:sass.Logger.silent})
await writeFile(join(out,'theme.css'),style.css)
await writeFile(join(out,'index.html'),await readFile(join(here,'src/index.html')))
const files=['web/index.html','web/theme.css',...Object.keys(result.metafile.outputs).map(x=>relative(here,resolve(here,x)).replaceAll('\\','/'))]
const hashes={}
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
