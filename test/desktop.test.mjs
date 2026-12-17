import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {createDesktop} from '../desktop.mjs'

test('loading the plugin leaves the desktop dormant',async () => {
  const desk = createDesktop({asset(){assert.fail('asset requested while closed')}})
  assert.equal(desk.status().open,false)
  assert.equal(desk.update({mouth:1}).open,false)
  assert.equal(desk.close().open,false)
  await desk.dispose()
  await assert.rejects(desk.open())
})

// Opt in on an interactive Windows x64 desktop with YUME_TEST_NATIVE=1.
// Hit-test two coordinates belonging to the fixture. No screenshots or screen reads.
const probeCode = String.raw`using System;
using System.Runtime.InteropServices;
class Probe {
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X,Y; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point position);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flag);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    static bool Hit(IntPtr window, Rect rect, double position) {
        var point = new Point {
            X = rect.Left + (int)((rect.Right - rect.Left)*position),
            Y = rect.Top + (int)((rect.Bottom - rect.Top)*position)
        };
        return GetAncestor(WindowFromPoint(point), 2) == window;
    }

    static void Main() {
        SetProcessDPIAware();
        IntPtr window = FindWindow(null, "YumeChat Live2D");
        if (window == IntPtr.Zero) { Console.WriteLine("missing"); return; }
        Rect rect;
        GetWindowRect(window, out rect);
        Console.WriteLine("{0}x{1} {2:X} {3} {4}", rect.Right - rect.Left, rect.Bottom - rect.Top,
            GetWindowLong(window,-20), Hit(window,rect,.05), Hit(window,rect,.4));
    }
}`

async function makeProbe(t) {
  const dir = await mkdtemp(join(tmpdir(),'YumeProbe-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const exe = join(dir,'probe.exe'), src = join(dir,'probe.cs')
  await writeFile(src,probeCode)
  const compiler = join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
  execFileSync(compiler,['/nologo','/target:exe','/out:'+exe,src],{windowsHide:true})
  return () => {
    const result = execFileSync(exe,[],{windowsHide:true,encoding:'utf8'}).trim()
    const [size,style,corner,middle] = result.split(' ')
    return {size,style:parseInt(style,16),corner,middle}
  }
}

async function until(condition,attempts=100) {
  for (let n=0;n<attempts;n++) {
    if (condition()) return
    await delay(50)
  }
  assert.fail('Timed out waiting for the dedicated WebView2 window')
}

const native = process.platform === 'win32' && process.arch === 'x64' && process.env.YUME_TEST_NATIVE === '1'
test('transparent native window, authenticated resources, controls and incremental state', {
  skip:!native,timeout:80000
},async t=>{
  const probe = await makeProbe(t)
  const requested = []
  let origin
  const desk = createDesktop({asset(req,res,path,source) {
    requested.push({path,source})
    origin = 'http://'+req.headers.host
    if (path === 'desktop.html') {
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end('<!doctype html><style>html,body{margin:0;background:transparent}body::after{content:"";display:block;margin:64px 0 0 64px;background:#f0a040;width:80px;height:80px}</style><script type="module" src="/yumechat/desktop.js"></script>')
    }
    if (path === 'desktop.js') {
      res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'})
      return res.end(`
        const api = window.yumeDesktop
        let count=0
        api.onState((state,patch) => {
          if ('mouth' in patch) {
            count++
            if (state.mouth===1) api.control({action:'speakLine',text:state.say.text,count})
          }
          if (patch.command) api.control(patch.command)
        })
        const res = await fetch('/yumechat/local/fixture/model')
        const blocked = await fetch('/yumechat/chat')
        api.control({action:'ready',theme:api.getState().theme,asset:await res.text(),blocked:blocked.status})
      `)
    }
    res.end('model')
  }})
  t.after(()=>desk.dispose())
  const first = await desk.open({width:256,height:256,theme:'aqua',localKey:'fixture'})
  assert.equal(first.open,true)
  await until(()=>desk.status().event?.action === 'ready')
  assert.deepEqual(desk.status().event,{id:1,action:'ready',theme:'aqua',asset:'model',blocked:404})
  assert.deepEqual(requested.map(r=>r.path),['desktop.html','desktop.js','local/fixture/model'])
  assert.ok(requested.every(r=>r.source.desktop && r.source.localKey === 'fixture'))
  assert.equal((await fetch(origin+'/yumechat/desktop.html')).status,403)
  await until(()=>probe().middle === 'True')
  const initial = probe()
  assert.equal(initial.corner,'False')
  assert.equal(initial.middle,'True')
  assert.equal(initial.style & 0x80028,0x80008)
  t.diagnostic('Native transparent surface at current DPI: '+initial.size)
  desk.update({say:{text:'台词测试'}})
  for (let n=1;n<=20;n++) { desk.update({mouth:n/20}); await delay(50) }
  await until(()=>desk.status().event?.action==='speakLine')
  assert.deepEqual(desk.status().event,{id:2,action:'speakLine',text:'台词测试',count:20})
  desk.update({command:{action:'clickThrough',value:true}})
  await until(()=>desk.status().clickThrough)
  desk.update({command:{action:'topmost',value:false}})
  await until(()=>!desk.status().topmost)
  await until(()=>(probe().style&0x80028)===0x80020)
  assert.equal(probe().middle,'False')
  desk.update({command:{action:'resize',width:320,height:390}})
  await until(()=>desk.status().width===320 && probe().size!==initial.size)
  assert.equal((await desk.open({clickThrough:false})).clickThrough,false)
  desk.update({command:{action:'close'}})
  await until(()=>!desk.status().open)
  await desk.dispose()
  await assert.rejects(fetch(origin+'/yumechat/desktop.html'))
})

test('camera window isolates its UI and transfers numeric fixtures only, without camera access', {
  skip:!native,timeout:65000
},async t=>{
  const frames = [], files = []
  const fixture = {yaw:1,pitch:2,roll:0,eyeL:1,eyeR:.9,mouthOpen:.25,mouthForm:.3,browL:.5,browR:.5}
  const camera = createDesktop({camera:true,onFace:p=>frames.push(p),asset(req,res,path,options){
    files.push({path,options})
    if (path==='camera.html') {
      res.writeHead(200,{'Content-Type':'text/html'})
      return res.end('<!doctype html><script type="module" src="./camera.js"></script>')
    }
    if (path==='camera.js') {
      res.writeHead(200,{'Content-Type':'text/javascript'})
      return res.end(`
        const {control} = window.yumeDesktop
        const denied = await fetch('./desktop.js')
        const task = await fetch('./runtime/mediapipe/face_landmarker.task')
        control({action:'face',value:{yaw:'invalid'}})
        control({action:'face',value:{...${JSON.stringify(fixture)},extra:'discard'}})
        control({action:'ready',denied:denied.status,task:await task.text()})
      `)
    }
    res.end('test-only')
  }})
  t.after(()=>camera.dispose())
  const initial = await camera.open({clickThrough:true,opacity:0})
  assert.equal(initial.width,300)
  assert.equal(initial.height,246)
  assert.equal(initial.clickThrough,false)
  assert.equal(initial.opacity,1)
  await until(()=>camera.status().event?.action==='ready')
  assert.deepEqual(camera.status().event,{action:'ready',id:1,denied:404,task:'test-only'})
  assert.deepEqual(files.map(f=>f.path),['camera.html','camera.js','runtime/mediapipe/face_landmarker.task'])
  assert.ok(files.every(f=>f.options.desktop && f.options.camera))
  assert.deepEqual(frames,[fixture])
  camera.close()
  assert.deepEqual(frames,[fixture,null])
})

// Only the test response installs this observer. Read the actual Cubism
// parameters after the app has applied its overrides and before the next pose.
function observeStage(modules) {
  const api=window.yumeDesktop
  const Stage=modules.flatMap(mod=>Object.values(mod)).find(type=>type?.prototype?.setMouth && type.prototype.setFace)
  if (!Stage) return api.control({action:'error',message:'Stage export not found'})
  const load=Stage.prototype.load
  Stage.prototype.load=async function (...args) {
    const result=await load.apply(this,args)
    if (!result) return result
    const modelId=args[0].id
    const internal=this.model.internalModel
    const core=internal.coreModel
    const value=id=>Number((core.getParameterValueById ? core.getParameterValueById(id) : core.getParamFloat(id)).toFixed(3))
    const samples={}
    let label,start
    const off=api.onState((state,patch)=>{
      if (!patch.probe) return
      label=patch.probe
      start=performance.now()
      if (label==='report') {
        label=''
        api.control({action:'ready',modelId,samples})
      } else samples[label]=[]
    })
    this.model.once('destroy',off)
    internal.on('beforeModelUpdate',()=>{
      if (!label || samples[label].length>=80) return
      samples[label].push([Math.round(performance.now()-start),value(this.ids.angleX),
        value(this.ids.eyeLOpen),value(this.ids.eyeROpen),value(this.mouthParamId)])
    })
    api.control({action:'ready',modelId,observer:true})
    return result
  }
}

test('face and speech share real desktop models and hand mouth control back after speech', {
  skip:!native,timeout:100000
},async t=>{
  const {asset}=await import('../index.mjs')
  const script=await readFile(new URL('../web/desktop.js',import.meta.url),'utf8')
  const dependencies=[...script.matchAll(/"(\.\/chunks\/[\w.-]+\.js)"/g)].map(m=>m[1])
  const prefix='('+observeStage.toString()+')(await Promise.all('+JSON.stringify(dependencies)+'.map(url=>import(url))));\n'
  const desk=createDesktop({asset(req,res,path,options) {
    if(path!=='desktop.js')return asset(req,res,path,options)
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'})
    res.end(prefix+script)
  }})
  t.after(()=>desk.dispose())

  // Opposing inputs make priority observable. During speech, the synthetic
  // face closes its mouth. The same frame that ends speech opens it again.
  const neutral={yaw:0,pitch:0,roll:0,eyeL:1,eyeR:1,mouthOpen:0,mouthForm:0,browL:0,browR:0}
  async function phase(probe,face,mouth,duration) {
    desk.update({probe,face,mouth})
    const timer=setInterval(()=>desk.update({face,mouth}),40)
    try { await delay(duration) } finally { clearInterval(timer) }
  }
  const models=[
    {id:'Hiyori',name:'Hiyori',entry:'Hiyori.model3.json',renderer:'purism',core:'cubism4'},
    {id:'11',name:'11',entry:'11.model.json',renderer:'legacy',core:'cubism2',missingMotions:['motions/my.mtn']}
  ]
  for (const model of models) {
    await desk.open({model,theme:'greenhouse',scale:.95,bubbleEnabled:true,bubblePosition:'top',clickThrough:true,
      config:{lipSyncEnabled:true,trackMode:'face',trackStrength:1,mouthParam:'auto'}})
    await until(()=>desk.status().event?.modelId===model.id && desk.status().event?.observer,400)
    await phase('speaking',neutral,1,700)
    await phase('stopped',{...neutral,mouthOpen:1},0,530)
    await phase('blink',{...neutral,yaw:.65,eyeL:0,eyeR:0},0,400)
    await phase('look',{...neutral,yaw:-.7},0,420)
    desk.update({probe:'report'})
    await until(()=>desk.status().event?.samples)
    const {speaking,stopped,blink,look}=desk.status().event.samples
    // Each sample is [elapsed ms, angle X, left eye, right eye, mouth].
    const after=stopped.find(row=>row[0]>=300)
    const low=stopped.filter(row=>row[0]<240).sort((a,b)=>a[4]-b[4])[0]
    t.diagnostic(JSON.stringify({id:model.id,speaking:speaking.at(-1),first:stopped[0],low,after,blink:blink.at(-1),look:look.at(-1)}))
    assert.ok(speaking.at(-1)[4]>.9)
    assert.ok(stopped[0][4]>0 && stopped[0][4]<.6)
    assert.ok(low?.[4]<.1)
    assert.ok(after?.[4]>.9)
    assert.deepEqual(blink.at(-1).slice(1,4),[19.5,0,0])
    assert.deepEqual(look.at(-1).slice(1,4),[-21,1,1])
  }
})
