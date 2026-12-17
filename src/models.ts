import { unzip, type Unzipped } from 'fflate'
import type { Live2DModelMeta } from '../../src/shared/types'

type Model = Live2DModelMeta
type Input = string | File | File[] | FileSystemDirectoryEntry
type Result = Model | { error: string } | { canceled: true }
type Asset = { path: string; data: Blob }
type Manifest = Record<string, any>
const base = '/yumechat/runtime/models/'
const builtins = {
  '11': { entry: '11.model.json', sizeKB: 12457, missing: ['motions/my.mtn'] },
  ATRI: { entry: 'ATRI.model3.json', sizeKB: 9482, missing: [] },
  Hiyori: { entry: 'Hiyori.model3.json', sizeKB: 4810, missing: [] }
}
const builtin = (id: string) => Object.prototype.hasOwnProperty.call(builtins, id)
const entryPattern = /\.model3?\.json$/i
const supported = /\.(?:json|moc3?|mtn|png|webp|jpe?g|mp3|wav|ogg|m4a)$/i
const maxBytes = 384 * 1024 * 1024
const maxFiles = 4096
const limitError = '模型文件过多或过大。单次导入最多 4096 个文件、384 MB。'
const canceled = { canceled: true } as const
class ImportIssue extends Error {}

// Catalog reads never load texture data. Each import/remove commits both stores together.
function storage() {
  let opening: Promise<IDBDatabase> | undefined
  function db(): Promise<IDBDatabase> {
    if (!opening) {
      opening = new Promise<IDBDatabase>((accept, reject) => {
        const request = indexedDB.open('yumechat.live2d', 1)
        request.onupgradeneeded = () => {
          const connection = request.result
          connection.createObjectStore('catalog', { keyPath: 'id' })
          connection.createObjectStore('assets')
          connection.createObjectStore('covers')
        }
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const connection = request.result
          connection.onversionchange = () => { connection.close(); opening = undefined }
          connection.onclose = () => { opening = undefined }
          accept(connection)
        }
      }).catch(error => { opening = undefined; throw error })
    }
    return opening
  }

  return async function transact<T>(stores: string[], mode: IDBTransactionMode,
      task: (store: (name: string) => IDBObjectStore, finish: (value: T) => void) => void) {
    const connection = await db()
    return new Promise<T>((resolve, reject) => {
      const tx = connection.transaction(stores, mode)
      let value: T
      tx.oncomplete = () => resolve(value)
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'))
      try { task(name => tx.objectStore(name), result => { value = result }) }
      catch (error) { tx.abort(); reject(error) }
    })
  }
}

function describe(id: string, entry: string, sizeKB: number, json: Manifest, missing: string[] = []): Model {
  const modern = /\.model3\.json$/i.test(entry)
  const refs = modern ? json.FileReferences : json
  const motions = (modern ? refs.Motions : refs.motions) || {}
  const names = (rows: unknown) => Array.isArray(rows)
    ? rows.map(r => r?.Name || r?.name).filter(name => typeof name === 'string' && !!name) : []
  const hit = names(modern ? json.HitAreas : json.hit_areas)
  return {
    id, entry, sizeKB, dir: builtin(id) ? base + id + '/' : '', name: builtin(id) ? id : entry.split('/').pop()!.replace(entryPattern, ''),
    importedAt: builtin(id) ? 0 : Date.now(), bundled: builtin(id), thumbnail: '', coreAvailable: true,
    core: modern ? 'cubism4' : 'cubism2', renderer: modern ? 'purism' : 'legacy',
    motions: Object.keys(motions).filter(g => Array.isArray(motions[g]) &&
      motions[g].some((clip: Manifest) => !!clip && !missing.includes(clip.File || clip.file))),
    expressions: names(modern ? refs.Expressions : refs.expressions), missingMotions: missing,
    hitAreas: hit.length ? hit : ['Head','Body']
  }
}

// File pickers do not expose absolute names. Ignore directories outside the selected root,
// executable content, project backups and platform-specific metadata.
function cleanPath(value: string): string {
  const path = value.replace(/\\/g, '/').normalize('NFC')
  if (!path || path.length > 1024 || /[:\0]/.test(path) || path.startsWith('/') || path.startsWith('__MACOSX/')) return ''
  const list: string[] = []
  for (const part of path.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') { if (!list.pop()) return ''; continue }
    if (part.startsWith('.') || part === '__proto__') return ''
    list.push(part)
  }
  return list.join('/')
}

function contentType(path: string) {
  const ext = path.split('.').pop()!.toLowerCase()
  const types: Record<string,string> = {png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg',
    webp:'image/webp', json:'application/json', wav:'audio/wav', mp3:'audio/mpeg', m4a:'audio/mp4', ogg:'audio/ogg'}
  return types[ext] || 'application/octet-stream'
}

async function unpack(file: File): Promise<Asset[]> {
  if (file.size > maxBytes) throw new ImportIssue(limitError)
  const compressed = new Uint8Array(await file.arrayBuffer())
  const items = await new Promise<Unzipped>((resolve, reject) => {
    let total = 0, count = 0
    unzip(compressed, {
      filter: info => {
        if (!supported.test(info.name) || !cleanPath(info.name)) return false
        if (++count > maxFiles || (total += info.originalSize) > maxBytes) throw new ImportIssue(limitError)
        return true
      }
    }, (error, files) => error ? reject(error) : resolve(files))
  })
  return Object.entries(items).map(([path, data]) => ({
    path, data: new Blob([data as Uint8Array<ArrayBuffer>], {type:contentType(path)})
  }))
}

function pick(folder: boolean): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.hidden = true
    if (folder) input.setAttribute('webkitdirectory', '')
    else input.accept = '.zip,.json,.moc,.moc3,.mtn,.png,.webp,.jpg,.jpeg,.wav,.mp3,.m4a,.ogg'
    const finish = () => { const files = Array.from(input.files || []); input.remove(); resolve(files) }
    input.onchange = finish
    input.oncancel = finish
    document.body.append(input)
    input.click()
  })
}

// A dropped directory only exposes an empty File. Capture its directory handle
// synchronously while the drag event is live, then read it during import.
function dropItems(transfer: DataTransfer): Input[] {
  const selected: Input[] = []
  const loose: File[] = []
  const add = (file: File) => /\.zip$/i.test(file.name) ? selected.push(file) : loose.push(file)
  for (const item of Array.from(transfer.items || [])) {
    if (item.kind !== 'file') continue
    const entry = item.webkitGetAsEntry?.()
    if (entry?.isDirectory) selected.push(entry as FileSystemDirectoryEntry)
    else {
      const file = item.getAsFile()
      if (file) add(file)
    }
  }
  if (!selected.length && !loose.length) Array.from(transfer.files).forEach(add)
  if (loose.length) selected.push(loose)
  return selected
}

async function readDirectory(root: FileSystemDirectoryEntry): Promise<Asset[]> {
  const files: Asset[] = []
  let bytes = 0, count = 0
  async function visit(folder: FileSystemDirectoryEntry, parent: string, depth: number): Promise<void> {
    if (depth > 32) throw new ImportIssue('模型文件夹层级过深。')
    const reader = folder.createReader()
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
      if (!batch.length) return
      for (const entry of batch) {
        if (++count > maxFiles) throw new ImportIssue(limitError)
        const path = cleanPath(parent + entry.name)
        if (!path) continue
        if (entry.isDirectory) await visit(entry as FileSystemDirectoryEntry, path + '/', depth + 1)
        else if (entry.isFile && supported.test(path)) {
          const data = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))
          if ((bytes += data.size) > maxBytes) throw new ImportIssue(limitError)
          files.push({path, data})
        }
      }
    }
  }
  await visit(root, '', 0)
  return files
}

// Browsers cannot read siblings of a single JSON file. Ask for a new user gesture
// before requesting directory access, keeping the chosen entry if there are several.
function askForAssets(): Promise<File[]> {
  return new Promise(resolve => {
    const prompt = document.createElement('dialog')
    const message = document.createElement('p')
    message.textContent = '模型 JSON 只记录资源位置。请选择包含此 JSON、模型和贴图的文件夹。'
    const select = document.createElement('button')
    select.textContent = '选择模型文件夹'
    select.className = 'btn primary'
    const cancel = document.createElement('button')
    cancel.textContent = '取消'
    cancel.className = 'btn ghost'
    prompt.append(message, select, cancel)
    document.body.append(prompt)
    select.onclick = () => { prompt.remove(); resolve(pick(true)) }
    cancel.onclick = prompt.oncancel = () => { prompt.remove(); resolve([]) }
    prompt.showModal()
  })
}

async function prepare(inputs: Asset[], requested?: string): Promise<{ model: Model; assets: Asset[] }> {
  const source = new Map<string, Asset>()
  const byName = new Map<string, Asset | null>()
  let bytes = 0
  for (const original of inputs) {
    const path = cleanPath(original.path)
    if (!path || !supported.test(path)) continue
    if (source.size >= maxFiles || (bytes += original.data.size) > maxBytes) throw new ImportIssue(limitError)
    const key = path.toLowerCase()
    const item = {path, data: original.data}
    if (source.has(key)) throw new ImportIssue('文件夹包含重名资源，请整理后重试。')
    source.set(key, item)
    const name = key.split('/').pop()!
    byName.set(name, byName.has(name) ? null : item)
  }
  const entries = [...source.values()].filter(f => entryPattern.test(f.path))
    .filter(f => !requested || f.path.split('/').pop()!.toLowerCase() === requested.toLowerCase())
  if (!entries.length) throw new ImportIssue('请选择包含 .model.json 或 .model3.json 入口的模型包。')
  if (entries.length > 1) throw new ImportIssue('找到多个模型。请先选中要导入的模型 JSON，再选择对应文件夹。')
  const entry = entries[0]
  if (entry.data.size > 8 * 1024 * 1024) throw new ImportIssue('模型入口文件过大，请检查 JSON。')
  let json: Manifest
  try { json = JSON.parse((await entry.data.text()).replace(/^\uFEFF/, '')) }
  catch { throw new ImportIssue('模型入口 JSON 解析失败。') }
  const modern = /\.model3\.json$/i.test(entry.path)
  const refs = modern ? json?.FileReferences : json
  const key = (legacy:string, modernName:string) => modern ? modernName : legacy
  const textures = refs?.[key('textures','Textures')]
  if (!refs || !Array.isArray(textures) || !textures.length) throw new ImportIssue('模型清单中没有贴图。')
  const parent = entry.path.slice(0, entry.path.lastIndexOf('/') + 1)
  // Rebase references to safe, flat names so Pixi resolves spaces, Unicode and escaped names
  // identically for folder selection, drag-and-drop and ZIP imports.
  const assets = new Map<Asset, Asset>()
  const resolveRef = (raw: unknown, matcher: RegExp): string | undefined => {
    if (typeof raw !== 'string' || !raw || /^[\\/]|[:\0]/.test(raw)) return
    let decoded = raw
    try { decoded = decodeURIComponent(raw) } catch { /* a literal percent sign */ }
    for (const ref of new Set([raw,decoded])) {
      const normalized = cleanPath(parent + ref).toLowerCase()
      if (!normalized || !matcher.test(normalized)) continue
      const item = source.get(normalized) || byName.get(normalized.split('/').pop()!)
      if (!item?.data.size) continue
      let rebased = assets.get(item)
      if (!rebased) {
        const suffix = normalized.match(/(?:\.(?:motion3|exp3|physics3|pose3|cdi3|userdata3))?\.[a-z0-9]+$/)![0]
        rebased = {path: 'asset-' + assets.size + suffix, data: item.data}
        assets.set(item, rebased)
      }
      return rebased.path
    }
  }
  const moc = key('model','Moc')
  const binary = resolveRef(refs[moc], modern ? /\.moc3$/ : /\.moc$/)
  if (!binary) throw new ImportIssue('缺少模型数据。请使用包含完整资源的 ZIP 或文件夹。')
  const header = new Uint8Array(await [...assets.values()][0].data.slice(0,4).arrayBuffer())
  if (!String.fromCharCode(...header).startsWith(modern ? 'MOC3' : 'moc')) throw new ImportIssue('模型数据与入口版本不一致。')
  refs[moc] = binary
  refs[key('textures','Textures')] = textures.map((file: unknown) => {
    const path = resolveRef(file, /\.(?:png|webp|jpe?g)$/)
    if (!path) throw new ImportIssue('缺少模型贴图。请使用包含完整资源的 ZIP 或文件夹。')
    return path
  })
  for (const option of modern ? ['Physics','PhysicsV2','Pose','UserData','DisplayInfo'] : ['physics','pose']) {
    const path = resolveRef(refs[option], /\.json$/)
    if (path) refs[option] = path
    else delete refs[option]
  }
  const file = key('file','File')
  const sound = key('sound','Sound')
  const clips = (rows: unknown, motion: boolean): Manifest[] => {
    if (!Array.isArray(rows)) return []
    const list: Manifest[] = []
    for (const clip of rows) {
      const path = resolveRef(clip?.[file], motion && !modern ? /\.mtn$/ : /\.json$/)
      if (!path) continue
      const audio = resolveRef(clip[sound], /\.(?:wav|mp3|m4a|ogg)$/)
      const row = {...clip, [file]: path}
      if (audio) row[sound] = audio
      else delete row[sound]
      list.push(row)
    }
    return list
  }
  const motions = key('motions','Motions')
  const groups: Record<string,Manifest[]> = Object.create(null)
  for (const [group, rows] of Object.entries(refs[motions] || {})) {
    if (group === '__proto__' || group === 'constructor') continue
    const valid = clips(rows, true)
    if (valid.length) groups[group] = valid
  }
  refs[motions] = groups
  const expressions = key('expressions','Expressions')
  if (refs[expressions]) refs[expressions] = clips(refs[expressions], false)
  const path = modern ? 'entry.model3.json' : 'entry.model.json'
  const data = new Blob([JSON.stringify(json)], {type: 'application/json'})
  const files = [{path,data}, ...assets.values()]
  const sizeKB = Math.ceil(files.reduce((sum, f) => sum + f.data.size, 0) / 1024)
  const model = describe('local-' + crypto.randomUUID(), path, sizeKB, json)
  model.name = entry.path.split('/').pop()!.replace(entryPattern, '').slice(0,96)
  return { model, assets: files }
}

export function createModels() {
  const transact = storage()
  const cache = new Map<string,Promise<Model>>()
  const bundled = (id: keyof typeof builtins): Promise<Model> => {
    if (!cache.has(id)) {
      const info = builtins[id]
      cache.set(id, fetch(base + id + '/' + info.entry).then(async response => {
        if (!response.ok) throw new Error('模型清单不可用')
        return describe(id, info.entry, info.sizeKB, await response.json(), info.missing)
      }).catch(error => { cache.delete(id); throw error }))
    }
    return cache.get(id)!
  }

  async function importPath(value: Input): Promise<Result> {
    try {
      if (typeof value === 'string') return {error:'浏览器无法直接读取本机路径，请选择 ZIP 或模型文件夹。'}
      let inputs: Asset[]
      let requested: string | undefined
      if ('isDirectory' in value) inputs = await readDirectory(value)
      else {
        let files = Array.isArray(value) ? value : [value]
        if (!files.length) return canceled
        if (files.length === 1 && entryPattern.test(files[0].name)) {
          requested = files[0].name
          files = await askForAssets()
          if (!files.length) return canceled
        }
        inputs = files.length === 1 && /\.zip$/i.test(files[0].name) ? await unpack(files[0]) :
          files.map(f => ({path: f.webkitRelativePath || f.name, data: f}))
      }
      const { model, assets } = await prepare(inputs, requested)
      await transact(['catalog','assets'], 'readwrite', store => {
        store('catalog').add(model)
        store('assets').add(assets, model.id)
      })
      return model
    } catch (error) {
      if (error instanceof ImportIssue) return {error:error.message}
      if (error instanceof DOMException && error.name === 'QuotaExceededError') return {error:'本地存储空间不足，请先清理不用的模型。'}
      return {error:'无法导入模型，请确认压缩包完整且浏览器允许本地存储。'}
    }
  }

  return {
    coreStatus: async () => ({cubism2:true, cubism4:true, legacy:true, purism:true}),
    installCore: async () => ({error:'此版本使用内置离线引擎。'}),
    rootDir: async () => '',
    reveal: async (_id: string) => ({ok:false}),
    async list(): Promise<Model[]> {
      const defaults = (['Hiyori','ATRI','11'] as const).map(id => bundled(id).catch(() => null))
      const catalog = transact<Model[]>(['catalog'], 'readonly', (store, finish) => {
        const query = store('catalog').getAll()
        query.onsuccess = () => finish(query.result)
      }).catch(() => [])
      const covers = transact<Record<string,string>>(['covers'], 'readonly', (store, finish) => {
        const results: Record<string,string> = Object.create(null)
        const cursor = store('covers').openCursor()
        cursor.onsuccess = () => {
          const row = cursor.result
          if (!row) { finish(results); return }
          results[String(row.key)] = row.value
          row.continue()
        }
      }).catch((): Record<string,string> => ({}))
      const [items, custom, thumbnails] = await Promise.all([Promise.all(defaults), catalog, covers])
      return [...custom.sort((a,b) => b.importedAt - a.importedAt), ...items.filter((item): item is Model => !!item)]
        .map(item => ({...item,thumbnail:thumbnails[item.id] || item.thumbnail}))
    },
    importPath, dropItems,
    importDialog: async () => importPath(await pick(false)),
    importFolderDialog: async () => importPath(await pick(true)),
    async source(id: string): Promise<File[]> {
      const assets = await transact<Asset[]>(['assets'], 'readonly', (store, finish) => {
        const query = store('assets').get(id)
        query.onsuccess = () => finish(query.result)
      })
      if (!assets?.length) throw new Error('当前浏览器未保存这个模型，请重新导入。')
      return assets.map(({path,data}) => {
        const f = new File([data],path,{type:contentType(path)})
        Object.defineProperty(f,'webkitRelativePath',{value:id+'/'+path})
        return f
      })
    },
    async remove(id: string) {
      if (builtin(id) || !id.startsWith('local-')) return {ok:false}
      return transact<{ok:boolean}>(['catalog','assets','covers'], 'readwrite', (store, finish) => {
        for (const name of ['catalog','assets','covers']) store(name).delete(id)
        finish({ok:true})
      }).catch(() => ({ok:false}))
    },
    async rename(id: string, name: string) {
      if (builtin(id) || !name.trim()) return {ok:false}
      return transact<{ok:boolean}>(['catalog'], 'readwrite', (store, finish) => {
        const query = store('catalog').get(id)
        query.onsuccess = () => {
          if (!query.result) { finish({ok:false}); return }
          store('catalog').put({...query.result, name:name.trim().slice(0,96)})
          finish({ok:true})
        }
      }).catch(() => ({ok:false}))
    },
    async saveThumb(id: string, dataUrl: string) {
      if ((!builtin(id) && !id.startsWith('local-')) || dataUrl.length > 6 * 1024 * 1024 ||
          !/^data:image\/(?:png|jpeg|webp);base64,/i.test(dataUrl)) return {ok:false}
      return transact<{ok:boolean}>(['covers'], 'readwrite', (store, finish) => {
        store('covers').put(dataUrl,id)
        finish({ok:true})
      }).catch(() => ({ok:false}))
    }
  }
}
