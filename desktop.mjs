import {spawn, execFile} from 'node:child_process'
import {createHash, randomBytes} from 'node:crypto'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'

const folder = fileURLToPath(new URL('./desktop/', import.meta.url))
// Microsoft.Web.WebView2 1.0.4402.50, net462 + win-x64 native loader.
const libraries = {
  'Microsoft.Web.WebView2.Wpf.dll':'da9582c0b67b8b787ac66717c7d795bd36553f42bc0b76ce3e8d339a519a69f5',
  'Microsoft.Web.WebView2.Core.dll':'e0d7ce1a7cd11f5ba3ca15986eef8fee405b40b72aa69d0fa98030baa910b9e7',
  'WebView2Loader.dll':'aab9cedc175f7c4173a864e4d8b5708ccde7a2bd5fd07ea7365e85944e6aaff3'
}
const allowed = /^(?:desktop\.(?:html|js|css)|theme\.css|chunks\/[^/]+\.(?:js|css)|runtime\/(?:purism|models)\/.+|local\/.+)$/
const cameraAssets = /^(?:camera\.(?:html|js|css)|theme\.css|chunks\/[^/]+\.(?:js|css)|runtime\/mediapipe\/(?:vision_wasm_(?:nosimd_)?internal\.(?:js|wasm)|face_landmarker\.task))$/
const faceFields = ['yaw','pitch','roll','eyeL','eyeR','mouthOpen','mouthForm','browL','browR']
const defaults = {width:360,height:520,opacity:1,topmost:true,clickThrough:false}
const errors = {
  compile:'无法准备桌面窗口，请检查安装包与 .NET Framework 4.8。',
  runtime:'请安装或修复 Microsoft Edge WebView2 运行时。',
  view:'无法启用 WebView2 透明合成，请检查 Windows 与显卡驱动。',
  navigation:'无法加载桌面工作台，请检查插件资源。',
  renderer:'桌面渲染器已退出，请重新打开。',
  timeout:'启动桌面窗口超时，请检查 WebView2 运行时。'
}
const fail = code => new Error(errors[code] || '无法启动 Live2D 桌面窗口。')

// The host may have credentials in its environment. Only forward OS locations.
function systemEnvironment() {
  const keys = ['SystemRoot','windir','ProgramFiles','ProgramFiles(x86)','ProgramW6432','USERPROFILE',
    'LOCALAPPDATA','APPDATA','TEMP','TMP','COMSPEC','PROCESSOR_ARCHITECTURE','SystemDrive','ProgramData']
  return Object.fromEntries(keys.filter(k => process.env[k]).map(k => [k,process.env[k]]))
}

async function prepare(dir, env, signal) {
  const framework = join(env.SystemRoot, 'Microsoft.NET','Framework64','v4.0.30319')
  const output = join(dir,'YumeWidget.exe')
  await Promise.all(Object.entries(libraries).map(async ([name,digest]) => {
    const data = await readFile(join(folder,'webview2',name))
    if (createHash('sha256').update(data).digest('hex') !== digest) throw fail('compile')
    await writeFile(join(dir,name), data, {flag:'wx'})
  }))
  const refs = ['System.Web.Extensions.dll','System.Drawing.dll','System.Xaml.dll',
    ...['PresentationFramework.dll','PresentationCore.dll','WindowsBase.dll'].map(n=>join(framework,'WPF',n)),
    ...Object.keys(libraries).filter(n=>n.startsWith('Microsoft')).map(n=>join(dir,n))]
  await promisify(execFile)(join(framework,'csc.exe'),['/nologo','/target:winexe','/platform:x64','/optimize+',
    '/out:'+output,...refs.map(path=>'/r:'+path),join(folder,'Widget.cs')],
    {env,cwd:dir,windowsHide:true,signal,timeout:25000})
  return output
}

// A fresh loopback origin per window. Only the native WebView adds the header.
// Neither the URL, the web page, nor the process command line contains the token.
async function listen(session,asset,camera) {
  const token = randomBytes(32).toString('hex')
  const paths = camera ? cameraAssets : allowed
  const server = session.server = createServer(async (req,res) => {
    const end = code => { res.writeHead(code); res.end() }
    if (session.closed || req.socket.remoteAddress !== '127.0.0.1' ||
        req.headers.host !== session.host || req.headers['x-yume-session'] !== token) return end(403)
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405)
    try {
      const raw = req.url?.split('?')[0] || ''
      if (!raw.startsWith('/yumechat/')) return end(404)
      const path = decodeURIComponent(raw.slice('/yumechat/'.length))
      if (!paths.test(path) || /[\0\\:]/.test(path) ||
          path.split('/').some(part=>!part || part.startsWith('.'))) return end(404)
      delete req.headers['x-yume-session']
      res.setHeader('Permissions-Policy','microphone=(), geolocation=(), display-capture=(), camera='+(camera?'(self)':'()'))
      res.setHeader('Referrer-Policy','no-referrer')
      if (path.endsWith('.html')) {
        res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
      }
      await asset(req,res,path,camera ? {desktop:true,camera:true} : {desktop:true,localKey:session.state.localKey})
    } catch {
      if (!res.headersSent) end(404)
      else res.destroy()
    }
  })
  await new Promise((resolve,reject) => {
    server.once('error',reject)
    server.listen(0,'127.0.0.1',resolve)
  })
  session.host = '127.0.0.1:' + server.address().port
  return {token, camera, url:'http://' + session.host + '/yumechat/' + (camera?'camera':'desktop') + '.html'}
}

function normalize(input) {
  const patch = {...input}
  for (const key of ['topmost','clickThrough']) if (key in patch) patch[key] = !!patch[key]
  for (const [key,min,max] of [['width',144,1200],['height',160,1600],['opacity',0.1,1]]) {
    if (!(key in patch)) continue
    if (!Number.isFinite(patch[key])) delete patch[key]
    else patch[key] = Math.max(min,Math.min(max,patch[key]))
  }
  return patch
}

export function createDesktop({asset,camera=false,onFace}) {
  let current = null, event, sequence = 0, disposed = false
  const initial = camera ? {...defaults,width:300,height:246} : defaults
  const jobs = new Set()
  function sendFace(value) {
    if (!camera || !onFace) return
    if (value !== null && (!value || !faceFields.every(k=>Number.isFinite(value[k])))) return
    const params = value === null ? null : Object.fromEntries(faceFields.map(k=>[k,value[k]]))
    try { onFace(params) } catch { /* the consuming workspace may have closed */ }
  }
  function status() {
    const {width,height,topmost,clickThrough,opacity} = current?.state || initial
    return {open:!!current?.open,topmost,clickThrough,width,height,opacity,...(event ? {event} : {})}
  }
  function update(input) {
    const session = current
    if (!session) return status()
    const patch = normalize(input)
    if (camera) { delete patch.clickThrough; delete patch.opacity }
    session.state = {...session.state,...patch}
    if (session.child?.stdin.writable) session.child.stdin.write(JSON.stringify(patch)+'\n')
    return status()
  }
  function stop(session, error) {
    if (!session || session.closed) return
    session.closed = true
    if (session === current) current = null
    if (camera) sendFace(null)
    if (error) {
      event = {id:++sequence, action:'error',message:error.message}
      session.reject(error)
    } else session.resolve(status())
    clearTimeout(session.timer)
    session.abort.abort()
    session.server?.close()
    session.server?.closeAllConnections()
    const child = session.child
    if (child && child.exitCode == null) {
      child.stdin.end('close\n')
      session.kill = setTimeout(()=>child.kill(),4000)
      session.kill.unref()
    }
  }
  function control(session,data) {
    if (!data || typeof data !== 'object') return
    const {action,value,width,height} = data
    switch(action) {
      case 'close': return stop(session)
      case 'face': return sendFace(value)
      case 'topmost': case 'clickThrough':
        return update({[action]:typeof value === 'boolean' ? value : !session.state[action]})
      case 'resize': return update({width,height})
      case 'tapChat': case 'stopVoice': case 'speakLine':
        if (camera) return
        event = {...data,id:++sequence}
        return
      case 'ready': case 'error':
        event = {...data,id:++sequence}
    }
  }
  async function run(session) {
    let dir
    try {
      dir = await mkdtemp(join(tmpdir(),'YumeChat-widget-'))
      const env = systemEnvironment()
      const exe = await prepare(dir,env,session.abort.signal).catch(()=>{throw fail('compile')})
      if (session.closed) return
      const init = await listen(session,asset,camera)
      if (session.closed) return
      const child = session.child = spawn(exe,[],{env,cwd:dir,stdio:['pipe','pipe','ignore']})
      const exited = new Promise(resolve => {
        child.once('error',()=>stop(session,fail('startup')))
        child.once('close',resolve)
      })
      child.stdin.on('error',()=>stop(session,fail('startup')))
      const output = createInterface({input:child.stdout,crlfDelay:Infinity})
      output.on('line',line=>{
        if (session.closed) return
        let message
        try { message = JSON.parse(line) } catch { return }
        if (message.type === 'open') {
          session.open = true
          clearTimeout(session.timer)
          session.resolve(status())
        }
        if (message.type === 'control') control(session,message.data)
        if (message.type === 'failed') stop(session,fail(message.code))
        if (message.type === 'closed') stop(session)
      })
      child.stdin.write(JSON.stringify({...init,state:session.state,profile:join(dir,'profile')})+'\n')
      await exited
      output.close()
      stop(session,session.open ? undefined : fail('startup'))
    } catch { stop(session,fail('startup')) }
    finally {
      clearTimeout(session.kill)
      session.server?.close()
      if (dir) await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:140}).catch(()=>{})
    }
  }
  async function open(input={}) {
    if (disposed) throw fail('startup')
    if (process.platform !== 'win32' || process.arch !== 'x64')
      throw new Error('Live2D 桌面窗口需要 Windows x64 桌面版。')
    if (current) {
      const session = current
      update(input)
      await session.ready
      return status()
    }
    const state = {...initial,...normalize(input)}
    if (camera) { state.clickThrough=false; state.opacity=1 }
    const session = current = {state,abort:new AbortController()}
    event = undefined
    session.ready = new Promise((resolve,reject)=>{session.resolve=resolve;session.reject=reject})
    session.timer = setTimeout(()=>stop(session,fail('timeout')),45000)
    const task = run(session)
    jobs.add(task)
    task.finally(()=>jobs.delete(task))
    return session.ready
  }
  function close() { stop(current); return status() }
  async function dispose() { disposed=true; close(); await Promise.allSettled(jobs) }
  return {open,update,status,close,dispose}
}
