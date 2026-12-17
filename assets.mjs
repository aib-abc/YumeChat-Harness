import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root=dirname(fileURLToPath(import.meta.url))
export const source=resolve(process.env.YUMECHAT_SOURCE||join(root,'..'))
const manifest=JSON.parse(await readFile(join(source,'public-assets.json'),'utf8'))
let count=0
for (const [key,digest] of Object.entries(manifest)) {
  if(!/^runtime\/(purism|models|lessons|scenes)\//.test(key)||key.includes('..')||key.includes('\\'))continue
  const bytes=await readFile(join(source,key))
  if(createHash('sha256').update(bytes).digest('hex')!==digest)throw Error('资源校验失败 '+key)
  const target=join(root,'web',key)
  await mkdir(dirname(target),{recursive:true})
  await writeFile(target,bytes)
  count++
}
console.log('Verified public assets:',count)
