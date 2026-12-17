import {restoreClips} from './sound'
import { marked } from 'marked'
import { DEFAULT_CHARACTER, DEFAULT_SETTINGS } from '../../src/shared/defaults'
import { lessonFiles, type LessonFile } from '../../src/shared/lessonFiles'
import { storySample } from '../../src/shared/storySample'
import {
  storyboardHtml, storyboardMarkdown, summarizeStory,
  type StoryExportKind, type StorySummary
} from '../../src/shared/storyboardFormat'
import type {
  AppSettings, CharacterCard, ChatSession, LLMConfig, StoryboardProject, StoryPrompt, StoryShot, TeachProject
} from '../../src/shared/types'

type Tables = {
  settings: AppSettings
  characters: CharacterCard[]
  sessions: ChatSession
  stories: StoryboardProject
  summaries: StorySummary
  lessons: TeachProject
}

// Keep the plugin separate from both the Harness profile and the desktop application.
// A story and its lightweight catalogue row always commit in the same transaction.
function database() {
  const opened = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('yumechat.harness', 1)
    req.onupgradeneeded = () => {
      for (const table of ['settings', 'characters', 'sessions', 'stories', 'summaries', 'lessons']) {
        req.result.createObjectStore(table)
      }
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close()
      resolve(req.result)
    }
  })

  async function read<T>(table: keyof Tables, id?: string) {
    const db = await opened
    return new Promise<T>((resolve, reject) => {
      const source = db.transaction(table).objectStore(table)
      const req = id === undefined ? source.getAll() : source.get(id)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }

  // Read/modify/write under a single IDB lock so quick consecutive edits do not lose fields.
  async function change<K extends keyof Tables>(
    table: K, id: string, update: Tables[K] | null | ((current?: Tables[K]) => Tables[K] | null)
  ) {
    const db = await opened
    return new Promise<Tables[K] | null>((resolve, reject) => {
      const tx = db.transaction(table === 'stories' ? ['stories', 'summaries'] : [table], 'readwrite')
      const target = tx.objectStore(table)
      let next: Tables[K] | null
      tx.oncomplete = () => resolve(next)
      tx.onabort = () => reject(tx.error || new Error('无法保存，请检查浏览器存储空间。'))
      const write = (current?: Tables[K]) => {
        try {
          next = typeof update === 'function' ? update(current) : update
          if (next) target.put(next, id)
          else target.delete(id)
          if (table === 'stories') {
            const summaries = tx.objectStore('summaries')
            if (next) summaries.put(summarizeStory(next as StoryboardProject), id)
            else summaries.delete(id)
          }
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
      // Ordinary session writes needn't fetch the entire previous chat history.
      if (typeof update !== 'function') write()
      else {
        const req = target.get(id)
        req.onsuccess = () => write(req.result)
      }
    })
  }

  return {
    get: <K extends keyof Tables>(table: K, id: string) => read<Tables[K] | undefined>(table, id),
    list: async <K extends 'sessions' | 'stories' | 'summaries' | 'lessons'>(table: K) =>
      (await read<Tables[K][]>(table)).sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)),
    change,
    put: async <K extends keyof Tables>(table: K, id: string, value: Tables[K]) => {
      await change(table, id, value)
      return value
    }
  }
}

function events<T>() {
  const listeners = new Set<(value: T) => void>()
  return {
    on(callback: (value: T) => void) {
      listeners.add(callback)
      return () => { listeners.delete(callback) }
    },
    emit(value: T) { for (const callback of listeners) callback(value) }
  }
}

function merge<T extends object>(base: T, patch?: Partial<T>): T {
  const result = { ...base }
  if (!patch) return result
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
    const value = patch[key]
    if (value === undefined) continue
    const old = base[key]
    result[key] = (old && value && typeof old === 'object' && typeof value === 'object' &&
      !Array.isArray(old) && !Array.isArray(value) ? merge(old, value) : value) as T[keyof T]
  }
  return result
}

function createStore(db: ReturnType<typeof database>) {
  const settingsChanged = events<AppSettings>()
  const charactersChanged = events<CharacterCard[]>()
  const defaults = structuredClone(DEFAULT_SETTINGS)
  defaults.ui.edgeChrome = false
  defaults.tts.enabled = false
  defaults.agent.enabled = false
  defaults.llm.model = 'auto'
  defaults.llm.baseUrl = 'harness://local'
  defaults.live2d.modelId = 'Hiyori'
  defaults.storyboard.engine = 'llm'
  defaults.storyboard.skillIds = []
  defaults.tts.warmupOnStart = false
  defaults.manim.rendererMode = 'html'

  // Only Harness owns the provider connection. Ignore desktop endpoint overrides, headers
  // and credentials even if an older component passes a complete settings object.
  let faceActive=false
  function hydrate(saved?: AppSettings, patch?: Partial<AppSettings>) {
    const current = merge(merge(defaults, saved), patch)
    const { model, provider } = current.llm as LLMConfig & { provider?: string }
    const selection = { ...defaults.llm, model: model || 'auto', provider: model && model !== 'auto' ? provider || '' : '' }
    current.llm = selection
    current.stt = { ...defaults.stt }
    current.tts.streamPlayback = false
    current.tts.warmupOnStart = false
    current.tts.mode = 'v2'
    return current
  }
  return {
    getSettings: async () => {
      const current=structuredClone(hydrate(await db.get('settings', 'current')))
      if(current.live2d.trackMode==='face')current.live2d.trackMode='mouse'
      return current
    },
    async saveSettings(patch: Partial<AppSettings>) {
      const next = (await db.change('settings', 'current', saved => {
        const current=hydrate(saved,patch)
        if(current.live2d.trackMode==='face')current.live2d.trackMode='mouse'
        return current
      }))!
      if(patch.live2d?.trackMode)faceActive=patch.live2d.trackMode==='face'
      if(faceActive)next.live2d.trackMode='face'
      settingsChanged.emit(next)
      return next
    },
    onSettingsChanged: settingsChanged.on,
    async getCharacters() {
      const existing = await db.get('characters', 'list')
      if (existing?.length) return existing
      return (await db.change('characters', 'list', list =>
        list?.length ? list : [structuredClone(DEFAULT_CHARACTER)]))!
    },
    async saveCharacters(list: CharacterCard[]) {
      if (!list.length) throw new Error('至少保留一个角色。')
      await db.put('characters', 'list', list)
      charactersChanged.emit(list)
      return list
    },
    onCharactersChanged: charactersChanged.on,
    listSessions: () => db.list('sessions').then(restoreClips),
    saveSession: (session: ChatSession) => db.put('sessions', session.id, session),
    async deleteSession(id: string) {
      await db.change('sessions', id, null)
      return true
    }
  }
}

function id(prefix: string) {
  return prefix + '-' + Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('')
}

type Message = { role: string; content: string }

// Use exactly the same transport as chat and LessonQuiz. No provider calls from the data layer.
function complete(config: LLMConfig, messages: Message[], signal: AbortSignal, progress?: (text: string) => void) {
  if (signal.aborted) return Promise.reject(new Error('已取消'))
  const requestId = id('compose')
  const llm = window.yuki.llm
  return new Promise<string>((resolve, reject) => {
    let text = ''
    let published = 0
    let finished = false
    const stop = () => { finish('已取消'); llm.abort(requestId) }
    const finish = (message?: string) => {
      if (finished) return
      finished = true
      off()
      signal.removeEventListener('abort', stop)
      if (message || !text.trim()) reject(new Error(message || '模型没有返回正文，请重试。'))
      else { progress?.(text); resolve(text.trim()) }
    }
    const off = llm.onEvent(event => {
      if (event.requestId !== requestId) return
      if (event.type === 'delta' && event.delta) {
        text += event.delta
        if (Date.now() - published >= 100) { progress?.(text); published = Date.now() }
      } else if (event.type === 'done') finish()
      else if (event.type === 'aborted') finish('已取消')
      else if (event.type === 'error') finish('生成失败，请检查模型与接口设置。')
    })
    signal.addEventListener('abort', stop, { once: true })
    void llm.chat({ requestId, config, messages }).then(result => {
      if (!result.ok) finish(result.aborted ? '已取消' : '生成失败，请检查模型与接口设置。')
    }).catch(() => finish('模型连接中断，请检查网络与接口设置。'))
  })
}

function download(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

const models = [
  { id: 'seedance-2.0', label: 'Seedance 2.0', hint: '每条不超过 15 秒，按镜头编号组织，台词用花括号。' },
  { id: 'seedance-2.5', label: 'Seedance 2.5', hint: '每条不超过 30 秒，写明整数秒时间轴和台词情绪。' },
  { id: 'wan-3.0', label: '万相 Wan 3.0', hint: '每条不超过 30 秒，每镜 2–5 秒，末尾列负向清单。' },
  { id: 'generic', label: '通用 / 其他模型', hint: '镜头描述和提示词不使用特定平台的语法。' }
]

async function storyPrompt(p: StoryboardProject, budget: number) {
  const target = models.find(m => m.id === p.targetModel) || models[3]
  const modes: Record<string, string> = { auto: '根据剧本选择', text: '纯文本', multimodal: '多模态参考', firstframe: '首尾帧' }
  const languages: Record<string, string> = { zh: '中文', ja: '日语', en: '英语', none: '无台词' }
  const skills = await Promise.all(p.skillIds.map(async skill => {
    const text = await window.yuki.skills.read(skill)
    return text.slice(0, Math.floor(budget / p.skillIds.length))
  }))
  return [
    '请将下列剧本改编成一份可拍摄的动画分镜稿。用中文回复，保持空间关系、视线和动作连续，每镜交代清楚人物表演、光影和转场。',
    ...skills.filter(Boolean),
    '目标模型为 ' + target.label + '。' + target.hint,
    '生成方式为' + (modes[p.genMode] || p.genMode) + '，画幅 ' + p.ratio + '，对白为' + (languages[p.dialogueLang] || p.dialogueLang) + '。',
    p.style && '风格为' + p.style,
    p.clipSeconds > 0 && '每条约 ' + p.clipSeconds + ' 秒。',
    ...p.characters.filter(c => c.name.trim()).map(c =>
      [c.name, c.look, c.voice, c.image ? '参考图由用户本地保留，仅依据文字设计。' : ''].filter(Boolean).join(' / ')),
    p.notes && '补充要求\n' + p.notes,
    '剧本\n' + p.script,
    '先写片名，再输出完整的 Markdown 分镜表。使用表头「镜号 | 景别 | 运镜 | 时长 | 画面 | 台词 | 声音 | 衔接」，每镜一行。时长用单一秒数。',
    '表格后逐条写视频提示词。每条用四级标题「#### 第 N 条」，另起一行写「参数：……」，再用独立的 text 代码块给出可直接复制的提示词。',
    '直接输出正文和提示词，整份回复不要包在代码块里。'
  ].filter(Boolean).join('\n\n')
}

// Tokenize once. Tables inside fenced examples are not shots, and escaped pipes stay in a cell.
function parseStory(output: string) {
  const source = output.trim().replace(/^(`{3,}|~{3,})\s*(?:md|markdown)\s*\n([\s\S]*)\n\1$/i, '$2')
  const clean = (text: string) => text.trim().replace(/^(\*\*|__|`)(.+)\1$/, '$2').trim()
  const shots: StoryShot[] = []
  const beats: StoryShot[] = []
  const prompts: StoryPrompt[] = []
  const fallback: StoryPrompt[] = []
  let title = ''
  let heading = ''
  let params = ''
  let promptLevel = 0
  for (const token of marked.lexer(source, { gfm: true })) {
    if (token.type === 'heading') {
      heading = clean(token.text)
      if (token.depth === 1 && !title && !/素材|假设|镜头表|分镜表|提示词/.test(heading)) title = heading.slice(0, 60)
      if (token.depth <= promptLevel) promptLevel = 0
      if (/提示词|prompts?/i.test(heading)) promptLevel = token.depth
      params = ''
    } else if (token.type === 'paragraph') {
      const match = /^(?:\*\*)?参数(?:\*\*)?\s*[:：]\s*(?:\*\*)?([^\n]*)/m.exec(token.text)
      if (match) params = match[1].trim()
    } else if (token.type === 'code') {
      const text = token.text.trim()
      if (!text || /^(md|markdown|json)$/i.test(token.lang || '')) continue
      const named = /第\s*[\d一二三四五六七八九十百〇零两]+\s*[条段]|^\d+[.、]|prompt\s*#?\d+/i.test(heading)
      const list = named || promptLevel ? prompts : fallback
      if (named || promptLevel || text.length > 20) list.push({ title: heading || '提示词 ' + (list.length + 1), params, text })
      params = heading = ''
    } else if (token.type === 'table') {
      const used = new Set<string>()
      const labels = token.header.map((cell: { text: string }, i: number) => {
        const base = clean(cell.text) || '列 ' + (i + 1)
        let label = base
        for (let n = 2; used.has(label); n++) label = base + ' (' + n + ')'
        used.add(label)
        return label
      })
      const first = labels[0]
      if (labels.length < 2 || /^(参数|素材|图片|音频|视频|项目|字段)/.test(first)) continue
      const beat = /^(节拍|招式|段落|分段|beat\b)/i.test(first)
      if (!beat && !/^(镜号|镜头|镜次|镜序|分镜|镜$|shot\b|no\b|#)/i.test(first) &&
        !/分镜|镜头表|招式表|shot\s*list|storyboard/i.test(heading)) continue
      const rows = beat ? beats : shots
      for (const row of token.rows) {
        const values = row.map((cell: { text: string }) => cell.text.trim().replace(/<br\s*\/?>/gi, '\n'))
        if (!values.some(Boolean)) continue
        const cells = Object.fromEntries(labels.map((key: string, i: number) => [key, values[i] || '']))
        rows.push({ no: clean(values[0]) || String(rows.length + 1), cells })
      }
    }
  }
  const rows = shots.length ? shots : beats
  return {
    title, shots: rows, shotColumns: Array.from(new Set(rows.flatMap(row => Object.keys(row.cells)))),
    prompts: prompts.length ? prompts : fallback
  }
}

function applyOutput(p: StoryboardProject, output: string) {
  const { title, ...parsed } = parseStory(output)
  if (!p.title || p.title === '未命名分镜') p.title = title || p.script.trim().split(/\r?\n/)[0].slice(0, 24) || '未命名分镜'
  return Object.assign(p, parsed, { output, status: 'ready' as const, error: undefined, updatedAt: Date.now() })
}

function exportText(p: StoryboardProject, kind: StoryExportKind): string {
  if (kind === 'html') return storyboardHtml(p)
  if (kind === 'board') return storyboardMarkdown(p)
  if (kind === 'json') return JSON.stringify({
    ...p, characters: p.characters.map(c => ({ ...c, image: c.image ? '(参考图已省略)' : '' }))
  }, null, 2)
  if (kind === 'csv') {
    // Model text must remain text when opened in spreadsheet applications.
    const cell = (s: string) => '"' + (/^\s*[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"'
    const cols = p.shotColumns.length ? p.shotColumns : ['镜号']
    return '\ufeff' + [cols, ...p.shots.map(s => cols.map(key => s.cells[key] || ''))]
      .map(row => row.map(cell).join(',')).join('\r\n')
  }
  if (kind === 'prompts') return p.prompts.map(x =>
    '### ' + x.title + (x.params ? '\n参数：' + x.params : '') + '\n\n' + x.text).join('\n\n---\n\n')
  return '# ' + p.title + '\n\n' + p.output
}

type Db = ReturnType<typeof database>
type Settings = () => Promise<AppSettings>

function createStoryboard(db: Db, settings: Settings) {
  const updates = events<{ id: string; kind: string; text: string }>()
  // Running is transient. Reloading a tab always leaves the last completed draft usable.
  const running = new Map<string, AbortController>()
  function status<T extends StorySummary | StoryboardProject>(p: T) {
    if (running.has(p.id)) p.status = 'running'
    return p
  }
  async function get(key: string) {
    const story = await db.get('stories', key)
    return story ? status(story) : null
  }
  async function create(init: Partial<StoryboardProject> = {}) {
    const cfg = (await settings()).storyboard
    const now = Date.now()
    const p: StoryboardProject = {
      title: '未命名分镜', script: '', skillIds: cfg.skillIds, targetModel: cfg.targetModel,
      genMode: cfg.genMode, style: '', ratio: cfg.ratio, clipSeconds: 0, dialogueLang: cfg.dialogueLang,
      characters: [], notes: '', engine: cfg.engine, output: '', shots: [], shotColumns: [],
      prompts: [], revisions: [], status: 'draft', ...init,
      id: id('sb'), createdAt: now, updatedAt: now
    }
    return db.put('stories', p.id, p)
  }
  async function run(key: string, instruction = '') {
    instruction = instruction.trim()
    const p = await get(key)
    if (!p) return { ok: false, project: null, error: '项目不存在。' }
    if (running.has(key)) return { ok: false, project: p, error: '这个分镜正在生成中。' }
    if (!p.script.trim() && !instruction) return { ok: false, project: p, error: '请先写剧本或镜头想法。' }
    const controller = new AbortController()
    running.set(key, controller)
    const emit = (kind: string, text: string) => updates.emit({ id: key, kind, text })
    try {
      emit('status', instruction ? '正在修改分镜…' : '正在生成分镜…')
      const { llm, storyboard } = await settings()
      const prompt = await storyPrompt(p, storyboard.skillBudget)
      const messages: Message[] = [{ role: 'user', content: prompt }]
      if (instruction) {
        if (p.output) messages.push({ role: 'assistant', content: p.output })
        messages.push({ role: 'user', content: '根据以下意见更新分镜，按原格式输出完整新版本。\n' + instruction })
      }
      const result = await complete({ ...llm, maxTokens: Math.max(llm.maxTokens, storyboard.llmMaxTokens) },
        messages, controller.signal, text => emit('delta', text))
      const project = await db.change('stories', key, current => {
        if (!current || controller.signal.aborted) throw new Error('已取消')
        current.lastPrompt = prompt
        current.revisions = [...current.revisions, { at: Date.now(), output: result, instruction: instruction || '首次生成' }].slice(-20)
        return applyOutput(current, result)
      })
      emit('done', '已完成 ' + project!.shots.length + ' 个镜头、' + project!.prompts.length + ' 条提示词。')
      return { ok: true, project }
    } catch (cause) {
      const error = controller.signal.aborted ? '已取消' : cause instanceof Error ? cause.message : '生成失败，请重试。'
      emit('error', error)
      return { ok: false, project: await db.get('stories', key) || null, error }
    } finally {
      running.delete(key)
    }
  }

  return {
    get, create, run, onProgress: updates.on,
    models: async () => models,
    list: async () => (await db.list('stories')).map(status),
    summaries: async () => (await db.list('summaries')).map(status),
    sample() {
      const sample = storySample()
      return create({ ...sample, status: 'ready', revisions: [{ at: Date.now(), instruction: '示例分镜', output: sample.output }] })
    },
    save(p: StoryboardProject) {
      return db.change('stories', p.id, current => {
        if (!current) return null
        const keys = ['title', 'script', 'skillIds', 'targetModel', 'genMode', 'style', 'ratio', 'clipSeconds',
          'dialogueLang', 'characters', 'notes', 'engine'] as const
        for (const key of keys) if (p[key] !== undefined) Object.assign(current, { [key]: p[key] })
        current.updatedAt = Date.now()
        return current
      })
    },
    async duplicate(key: string) {
      const p = await get(key)
      if (!p) return null
      return create({ ...p, title: p.title + ' 副本', status: 'draft', output: '', shots: [], shotColumns: [],
        prompts: [], revisions: [], error: undefined, lastPrompt: undefined })
    },
    async cancel(key: string) {
      const controller = running.get(key)
      controller?.abort()
      return { ok: !!controller }
    },
    async remove(key: string) {
      running.get(key)?.abort()
      await db.change('stories', key, null)
      return { ok: true }
    },
    async restore(key: string, index: number) {
      if (running.has(key)) return null
      return db.change('stories', key, current => {
        if (!current?.revisions[index]) return current || null
        return applyOutput(current, current.revisions[index].output)
      })
    },
    async exportAs(key: string, kind: StoryExportKind) {
      const p = await get(key)
      if (!p) return { ok: false, error: '项目不存在。' }
      const ext = ['html', 'csv', 'json'].includes(kind) ? kind : 'md'
      const suffix = kind === 'prompts' ? '-提示词' : kind === 'html' || kind === 'board' ? '-分镜稿' : ''
      const name = (p.title || 'storyboard').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 60) + suffix + '.' + ext
      const data = new Blob([exportText(p, kind)], { type: (ext === 'json' ? 'application/json' : 'text/' + ext) + ';charset=utf-8' })
      const url = URL.createObjectURL(data)
      try {
        download(url, name)
        return { ok: true, path: name }
      } finally { setTimeout(() => URL.revokeObjectURL(url), 30000) }
    }
  }
}

function createClassroom(db: Db, settings: Settings) {
  const updates = events<{ projectId: string; phase: TeachProject['status']; message: string; percent: number }>()
  const active = new Map<string, AbortController>()
  const get = async (key: string) => await db.get('lessons', key) || null
  const save = (p: TeachProject) => db.put('lessons', p.id, { ...p, updatedAt: Date.now() })
  return {
    lessons: async () => Object.keys(lessonFiles) as LessonFile[],
    async saveCourse() {
      download('/yumechat/runtime/lessons/' + encodeURIComponent(lessonFiles.archive), lessonFiles.archive)
      return 'saved' as const
    },
    list: () => db.list('lessons'),
    get, save, onProgress: updates.on,
    create(question: string, brief = '') {
      const now = Date.now()
      return save({
        id: id('lesson'), title: question.trim().split(/\r?\n/)[0].slice(0, 40) || '新讲解',
        question, brief, status: 'draft', sceneFile: '', videoFile: '', log: '', segments: [], createdAt: now, updatedAt: now
      })
    },
    async rename(key: string, title: string) {
      const project = await db.change('lessons', key, p => p ? { ...p, title, updatedAt: Date.now() } : null)
      return project ? { ok: true, project } : { ok: false }
    },
    async remove(key: string) {
      active.get(key)?.abort()
      await db.change('lessons', key, null)
      return { ok: true }
    },
    async cancel() {
      const ok = active.size > 0
      for (const controller of active.values()) controller.abort()
      return { ok }
    },
    async generate(key: string, brief?: string) {
      const p = await get(key)
      if (!p) return { ok: false, project: null, error: '找不到这份讲解。' }
      if (active.has(key)) return { ok: false, project: p, error: '正在生成讲解。' }
      const controller = new AbortController()
      active.set(key, controller)
      const prompt = [
        '请为这道题写一份中文讲解，先理清条件，再分步推导，说明容易出错的地方，最后验证结论。',
        '用空行分隔各段，每段可以直接朗读。请勿输出代码或工具调用。',
        p.question, brief ?? p.brief
      ].filter(Boolean).join('\n\n')
      try {
        updates.emit({ projectId: key, phase: 'scripting', message: '正在编写讲解…', percent: 10 })
        const { llm } = await settings()
        const text = await complete({ ...llm, maxTokens: Math.max(llm.maxTokens, 3000) },
          [{ role: 'user', content: prompt }], controller.signal)
        const segments = text.split(/\r?\n\s*\n/).filter(Boolean).map((narration, i) => ({
          id: id('seg'), section: '第 ' + (i + 1) + ' 段', narration, seconds: Math.max(2, Math.round(narration.length / 4))
        }))
        const project = await db.change('lessons', key, current => {
          if (!current || controller.signal.aborted) throw new Error('已取消')
          return { ...current, prompt, brief: brief ?? current.brief, status: 'ready', segments, updatedAt: Date.now() }
        })
        updates.emit({ projectId: key, phase: 'ready', message: '讲解已保存。', percent: 100 })
        return { ok: true, project }
      } catch (cause) {
        const error = controller.signal.aborted ? '已取消' : cause instanceof Error ? cause.message : '生成失败，请重试。'
        updates.emit({ projectId: key, phase: p.status, message: error, percent: 0 })
        return { ok: false, project: await get(key), error }
      } finally { active.delete(key) }
    }
  }
}

export function createData() {
  const db = database()
  const store = createStore(db)
  return {
    store,
    storyboard: createStoryboard(db, store.getSettings),
    teach: createClassroom(db, store.getSettings)
  }
}

