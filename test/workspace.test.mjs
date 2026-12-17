import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {apply} from '../index.mjs'

let route,last
const llm={
  listProviders:()=>[{id:'testing',private:'private-data'}],
  listModels:async()=>[{id:'example',name:'Test model',maxTokens:2000,private:'private-data'}],
  async prepareCall(config){
    return {config,async *stream(call){
      last=call
      yield {type:'text-delta',text:'你'}
      yield {type:'reasoning-delta',text:'private-data'}
      yield {type:'text-delta',text:'好'}
    }}
  }
}
const effects=[]
const effect=fn=>effects.push(fn())
apply({effect,webServer:{register(r){route=r;return ()=>{}}},inject:(deps,fn)=>fn({llm,effect})})
const server=createServer((req,res)=>route.handler(req,res,{principal:{kind:req.headers['x-guest']?'guest':'owner'},signal:new AbortController().signal}))
server.listen(0,'127.0.0.1')
await once(server,'listening')
const get=(path,options)=>fetch('http://127.0.0.1:'+server.address().port+'/yumechat/'+path,options)
after(()=>{server.close();for(const cleanup of effects)cleanup?.()})
const manifest=JSON.parse(await readFile(new URL('../release-files.json',import.meta.url),'utf8'))
test('browser module, static assets and versioned manifest',async()=>{
  assert.equal(route.path,'/yumechat')
  assert.equal(route.auth,'required')
  const frame=await get('index.html')
  assert.equal(frame.status,200)
  assert.match(await frame.text(),/app\.js/)
  for(const [file,digest] of Object.entries(manifest)){
    assert.match(file,/^web\//)
    assert.equal(createHash('sha256').update(await readFile(new URL('../'+file,import.meta.url))).digest('hex'),digest,file)
  }
  for(const source of Object.keys(manifest).filter(key=>key.endsWith('.js'))){
    assert.equal((await get(source.slice(4),{method:'HEAD'})).status,200,source)
  }
  const path=Object.keys(manifest).find(k=>k.endsWith('.mp4')).slice(4)
  const media=await get(path,{headers:{Range:'bytes=0-15'}})
  assert.equal(media.status,206)
  assert.equal((await media.arrayBuffer()).byteLength,16)
})
test('deny anonymous, traversal and non-JSON POST',async()=>{
  assert.equal((await get('index.html',{headers:{'x-guest':'1'}})).status,403)
  assert.equal((await get('..%2Findex.mjs')).status,404)
  assert.equal((await get('chat',{method:'POST',body:'{}'})).status,403)
})
test('host provider, streaming, role mapping, no private fields exposed',async()=>{
  const result=await (await get('catalog.json')).json()
  assert.deepEqual(result,[{provider:'testing',model:'example',name:'Test model',maxTokens:2000}])
  const response=await get('chat',{method:'POST',headers:{'x-yumechat':'chat','content-type':'application/json'},
    body:JSON.stringify({model:'auto',maxTokens:3000,messages:[{role:'system',content:'系统'},{role:'user',content:'测试'}]})})
  assert.equal(response.status,200)
  assert.deepEqual((await response.text()).trim().split('\n').map(x=>JSON.parse(x)),[{delta:'你'},{delta:'好'},{done:true}])
  assert.equal(last.system,'系统')
  assert.equal(last.maxTokens,2000)
  assert.equal(last.messages[0].content[0].text,'测试')
})

test('an unavailable provider cannot silently forward chat to another provider',async()=>{
  const reply=await get('chat',{method:'POST',headers:{'x-yumechat':'chat','content-type':'application/json'},
    body:JSON.stringify({provider:'missing',model:'example',messages:[{role:'user',content:'test'}]})})
  assert.equal(reply.status,409)
})

test('speech, desktop and camera are private, camera frames do not open hardware',async()=>{
  for(const path of ['camera.html','desktop.html','runtime/mediapipe/face_landmarker.task']){
    assert.equal((await get(path)).status,404,path)
  }
  for(const path of ['speech','desktop']){
    const payload={method:'POST',body:JSON.stringify({action:'status'})}
    assert.equal((await get(path,payload)).status,403)
    assert.equal((await get(path,{...payload,headers:{'x-yumechat':path,'x-guest':'1'}})).status,403)
  }
  const post=async action=>await get('desktop',{method:'POST',headers:{'x-yumechat':'desktop','content-type':'application/json'},body:JSON.stringify({action})})
  assert.equal((await (await post('status')).json()).open,false)
  assert.deepEqual(await (await post('camera-frame')).json(),{open:false,seq:0,face:null})
  assert.equal((await post('unknown')).status,400)
  assert.equal((await get('desktop/upload/local-00000000-0000-0000-0000-000000000000/script.js',{
    method:'POST',headers:{'x-yumechat':'desktop'},body:'test'
  })).status,400)
})
