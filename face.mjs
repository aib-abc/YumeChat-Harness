import {createHash} from 'node:crypto'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {homedir} from 'node:os'

// Load the model from its publisher only when the user opens the camera panel.
const digest='64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'
const source='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const dir=join(process.env.LOCALAPPDATA||homedir(),'YumeChat','Harness','face')
const file=join(dir,'face_landmarker.task')
const valid=data=>data.byteLength===3758596&&createHash('sha256').update(data).digest('hex')===digest
let loading
async function load(){
  const cached=await readFile(file).catch(()=>null)
  if(cached&&valid(cached))return cached
  const r=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(20000)})
  if(!r.ok)throw Error()
  const bytes=Buffer.from(await r.arrayBuffer())
  if(!valid(bytes))throw Error()
  await mkdir(dir,{recursive:true})
  await writeFile(file,bytes)
  return bytes
}
export async function deliverFaceModel(res){
  try{
    const bytes=await (loading??=load().finally(()=>{loading=undefined}))
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'private, max-age=86400'})
    res.end(bytes)
  }catch{res.writeHead(503);res.end()}
}
