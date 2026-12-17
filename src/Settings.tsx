import React, { useEffect, useRef, useState } from 'react'
import { useApp } from '../../src/renderer/src/store/app'
import Icon from '../../src/renderer/src/components/Icon'
import { pickStageModel, resolveStage } from '../../src/renderer/src/lib/stageConfig'
import type { AppSettings, LLMConfig, Live2DSettings, ThemeName, UIConfig } from '../../src/shared/types'
import {Voice,DesktopSettings} from './Voice'
import './settings.css'

type Provider = { model: string; provider: string; name: string }
type ChatConfig = LLMConfig & { provider?: string }
type Placement = Pick<Live2DSettings, 'scale' | 'offsetX' | 'offsetY'>
type Patch = { ui?: Partial<UIConfig>; live2d?: Partial<Live2DSettings>; llm?: ChatConfig }

const themes: [ThemeName, string, string][] = [
  ['neon', '樱纸', 'M15 15C8 7 3 15 10 19C5 25 14 28 16 20C20 27 27 22 21 17C29 12 20 6 17 15C21 4 11 3 15 15ZM15 15l2 1'],
  ['sakura', '绯樱', 'M19 6A10 10 0 1 0 26 20A10 10 0 0 1 19 6ZM22 7l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z'],
  ['mint', '薄荷', 'M7 25L20 12M10 22C8 11 15 9 25 7C25 21 18 25 10 22ZM15 17l1-4M15 17l5 1'],
  ['violet', '紫藤', 'M7 8Q18 13 25 6M11 10Q6 17 11 18Q16 17 11 10ZM18 10Q10 22 18 26Q26 22 18 10ZM24 8Q20 14 24 16Q28 14 24 8'],
  ['ember', '蜜橘', 'M23 18A8 8 0 1 1 7 18A8 8 0 1 1 23 18ZM16 10Q17 4 25 6Q22 11 16 10ZM11 18l1-2'],
  ['yuru', '悠哉露营', 'M5 24L18 7M12 7L25 24H5M11 24L15 17L19 24M23 9L27 16H20M24 16V21'],
  ['greenhouse', '温室植物园', 'M5 24V13L16 5L27 13V24ZM16 24V15M16 20Q7 21 10 14Q15 14 16 20ZM16 17Q17 11 22 13Q23 18 16 17Z'],
  ['aqua', '治愈水族馆', 'M6 16Q14 5 22 15L27 11V21L22 17Q14 27 6 16ZM12 15h.3M9 8h.3M15 5h.3'],
  ['letter', '自动手记人偶局', 'M5 9H27V24H5ZM5 9L16 17L27 9M5 24L13 15M19 15L27 24M18 17A2 2 0 1 1 14 17A2 2 0 1 1 18 17'],
  ['cyber', '电子脑神经拟态', 'M5 9H11L17 16H27M5 16H11L17 23H27M17 9H24M5 23H11M26 8a1 1 0 1 1-2 0a1 1 0 1 1 2 0']
]

function save(patch: Patch) {
  // The browser store deep-merges patches in a single IndexedDB transaction. Passing only
  // changed fields prevents rapid toggles from overwriting a neighbour's pending save.
  return useApp.getState().patchSettings(patch as Partial<AppSettings>)
    .catch(() => useApp.getState().toast('保存失败，请检查浏览器存储空间。', 'err'))
}

function Toggle({ label, on, change }: { label: string; on: boolean; change: (v: boolean) => void }) {
  return <button type="button" className="yp-toggle" role="switch" aria-checked={on} onClick={() => change(!on)}>
    {label}<i aria-hidden="true" />
  </button>
}

function Slider({ label, value, min, max, step = .01, change, preview }: {
  label: string; value: number; min: number; max: number; step?: number
  change: (v: number) => void; preview?: (v: number) => void
}) {
  const [edit, setEdit] = useState<number | null>(null)
  const next = useRef<number | null>(null)
  const timer = useRef<number>()
  const displayed = edit ?? value
  const text = step >= 1 ? displayed + ' px' : Math.round(displayed * 100) + '%'
  const commit = () => {
    clearTimeout(timer.current)
    if (next.current === null) return
    change(next.current)
    next.current = null
    setEdit(null)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return <label className="yp-slider">
    <span>{label}<output>{text}</output></span>
    <input type="range" aria-label={label} aria-valuetext={text} min={min} max={max} step={step} value={displayed}
      style={{ '--pct': Math.min(100, Math.max(0, (displayed - min) * 100 / (max - min))) + '%' } as React.CSSProperties}
      onChange={e => {
        next.current = e.currentTarget.valueAsNumber
        setEdit(next.current)
        preview?.(next.current)
        clearTimeout(timer.current)
        timer.current = window.setTimeout(commit, 160)
      }}
      onBlur={commit} onPointerUp={commit} onKeyUp={commit} />
  </label>
}

function Appearance() {
  const ui = useApp(s => s.settings.ui)
  return <section className="yp-card">
    <h2><Icon name="palette" size={19}/>外观</h2>
    <div className="yp-themes" role="group" aria-label="界面主题">
      {themes.map(([theme, label, path]) => <button key={theme} type="button" aria-pressed={ui.theme === theme}
        title={label} onClick={() => save({ ui: { theme } })}>
        <span data-theme={theme} aria-hidden="true">
          <svg viewBox="0 0 32 32"><path d={path}/></svg>
        </span>
        <strong>{label}</strong>
      </button>)}
    </div>
    <div className="yp-pair">
      <Toggle label="界面动效" on={ui.motion !== false} change={motion => save({ ui: { motion } })} />
      <Toggle label="磨砂边缘" on={ui.frostedEdges !== false} change={frostedEdges => save({ ui: { frostedEdges } })} />
    </div>
    <div className="yp-pair">
      <Slider label="字号缩放" value={ui.fontScale} min={.85} max={1.35} step={.05} change={fontScale => save({ ui: { fontScale } })}/>
      <Slider label="面板不透明度" value={ui.glass} min={.4} max={1} change={glass => save({ ui: { glass } })}/>
    </div>
  </section>
}

const optionValue = ({ provider, model }: Provider) => JSON.stringify([provider, model])
function ProviderPicker() {
  const llm: ChatConfig = useApp(s => s.settings.llm)
  const [catalog, setCatalog] = useState<Provider[]>([])
  const [attempt, retry] = useState(0)
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    void fetch('/yumechat/catalog.json', { cache: 'no-store', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then(items => {
        if (!Array.isArray(items)) throw new Error()
        const unique = new Map<string, Provider>()
        for (const item of items) {
          if (typeof item?.provider !== 'string' || typeof item.model !== 'string' || !item.model) continue
          unique.set(optionValue(item), { model: item.model, provider: item.provider, name: typeof item.name === 'string' ? item.name : '' })
        }
        if (controller.signal.aborted) return
        setCatalog([...unique.values()])
        setStatus('loaded')
      }).catch(() => { if (!controller.signal.aborted) setStatus('error') })
    return () => controller.abort()
  }, [attempt])
  const selected = catalog.find(item => item.model === llm.model && item.provider === llm.provider)
  const unavailable = llm.model !== 'auto' && !selected
  return <section className="yp-card">
    <h2><Icon name="server" size={18}/>模型服务
      <button className="yp-action" disabled={status === 'loading'} type="button" onClick={() => retry(i => i + 1)}>
        <Icon name="refresh" size={13}/>刷新列表
      </button>
    </h2>
    <select className="select" aria-label="Harness 对话模型" value={selected ? optionValue(selected) : unavailable ? 'missing' : 'auto'}
      onChange={e => {
        const choice = catalog.find(item => optionValue(item) === e.currentTarget.value)
        void save({ llm: { ...llm, model: choice?.model || 'auto', provider: choice?.provider || '' } })
      }}>
      <option value="auto">自动 · 跟随 Harness</option>
      {unavailable && <option value="missing" disabled>{llm.model} · {status === 'loading' ? '读取中' : '当前不可用'}</option>}
      {catalog.map(item => <option value={optionValue(item)} key={optionValue(item)}>
        {item.name || item.model} · {item.provider}{item.name && item.name !== item.model ? ' / ' + item.model : ''}
      </option>)}
    </select>
    <p role="status">{status === 'loading' ? '正在读取 Harness 模型列表…' :
      status === 'error' ? '读取失败，可刷新重试或选择自动。' :
      unavailable ? '之前选择的模型暂不可用，请重新选择。' :
      catalog.length ? '聊天、分镜与课堂共用该模型。服务凭据由 Harness 管理。' : '尚无可选模型。请在 Harness 中配置模型服务后刷新。'}</p>
  </section>
}

function QuickReplies() {
  const phrases = useApp(s => s.settings.ui.quickPhrases) || []
  const [draft, write] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const valid = draft.trim() && !phrases.includes(draft.trim())
  return <section className="yp-card">
    <h2><Icon name="chat" size={18}/>快捷短语</h2>
    <div className="yp-phrases">
      {phrases.map((phrase, index) => <span key={phrase + index}>{phrase}
        <button type="button" aria-label={'移除“' + phrase + '”'} onClick={() =>
          save({ ui: { quickPhrases: phrases.filter((_, i) => i !== index) } })}><Icon name="close" size={13}/></button>
      </span>)}
    </div>
    <form onSubmit={e => {
      e.preventDefault()
      if (!valid) return
      void save({ ui: { quickPhrases: [...phrases, draft.trim()] } })
      write('')
      input.current?.focus()
    }}>
      <input className="input" ref={input} aria-label="新快捷短语" placeholder="输入常用短语" value={draft}
        onChange={e => write(e.target.value)} />
      <button type="submit" className="btn sm" disabled={!valid}><Icon name="plus" size={14}/>添加</button>
    </form>
  </section>
}

const directions = [['top', '上方'], ['right', '右侧'], ['bottom', '下方'], ['left', '左侧']] as const
function Stage() {
  const character = useApp(s => s.activeCharacter())
  const live2d = useApp(s => s.settings.live2d)
  const width = useApp(s => s.settings.ui.stageWidth)
  const models = useApp(s => s.models)
  const stage = resolveStage(character, live2d)
  const model = pickStageModel(models, stage.modelId)
  const [preview, setPreview] = useState<Partial<Placement>>({})
  const place = { ...stage, ...preview }
  const move = (patch: Partial<Placement>) => {
    setPreview({})
    const state = useApp.getState()
    const current = state.activeCharacter()
    if (current.stage?.modelId) {
      void state.upsertCharacter({ ...current, stage: { ...current.stage, ...patch } })
        .catch(() => state.toast('未能保存角色位置。', 'err'))
    } else void save({ live2d: patch })
  }
  const renderControl = (key: keyof Placement, label: string, min: number, max: number) =>
    <Slider label={label} value={stage[key]} min={min} max={max} preview={v => setPreview({ [key]: v })} change={v => move({ [key]: v })}/>
  return <section className="yp-card">
    <h2><Icon name="cube" size={18}/>角色舞台
      <button type="button" className="yp-action" onClick={() => useApp.getState().setTab('models')}>管理模型<Icon name="chevronRight" size={14}/></button>
    </h2>
    <div className="yp-pair">
      <Toggle label="显示舞台" on={live2d.showInApp} change={showInApp => {
        if (showInApp) useApp.getState().setStagePanel(true)
        void save({ live2d: { showInApp } })
      }}/>
      <Toggle label="文字气泡" on={live2d.bubbleEnabled} change={bubbleEnabled => save({ live2d: { bubbleEnabled } })}/>
    </div>
    <div className="yp-stage">
      <div className="yp-preview" aria-label="舞台位置示意" role="img">
        <div className="yp-position" style={{ left: place.offsetX * 100 + '%', top: place.offsetY * 100 + '%' }}>
          <svg aria-hidden="true" width="68" height="76" viewBox="0 0 68 76" style={{ transform: 'scale(' + place.scale + ')' }}>
            <path d="M6 76Q8 49 34 49Q60 49 62 76" fill="var(--a2)"/>
            <path d="M25 51L34 62L43 51" fill="var(--paper-2)"/>
            <circle cx="34" cy="32" r="23" fill="var(--paper-2)"/>
            <path d="M10 34C6 1 47-3 56 19L60 34Q43 30 35 18Q27 31 10 34Z" fill="var(--a1)"/>
            <path d="M26 35V38M42 35V38M31 44Q34 47 37 44" fill="none"/>
          </svg>
          {live2d.bubbleEnabled && <i data-side={live2d.bubblePosition}><b/><b/><b/></i>}
        </div>
      </div>
      <div className="yp-controls">
        <strong title={model?.name}>{model?.name || '未选择模型'}</strong>
        {renderControl('scale', '模型缩放', .06, 3)}
        <Slider label="舞台宽度" value={width || 420} min={260} max={760} step={10} change={stageWidth => save({ ui: { stageWidth } })}/>
      </div>
    </div>
    <div className="yp-pair">
      {renderControl('offsetX', '水平位置', -.4, 1.4)}
      {renderControl('offsetY', '垂直位置', -.4, 1.6)}
    </div>
    <div className="yp-reset">
      <span>{stage.perCharacter ? character.name + ' 的专属位置' : '通用舞台位置'}</span>
      <button type="button" className="yp-action" onClick={() => move({ scale: 1, offsetX: .5, offsetY: .62 })}>
        <Icon name="reset" size={13}/>还原位置与缩放
      </button>
    </div>
    <div className="yp-directions" role="group" aria-label="气泡方向">
      {directions.map(([bubblePosition, label]) => <button type="button" key={bubblePosition}
        aria-pressed={live2d.bubblePosition === bubblePosition} disabled={!live2d.bubbleEnabled}
        onClick={() => save({ live2d: { bubblePosition } })}>{label}</button>)}
    </div>
  </section>
}

export default function Settings() {
  const [panel,select]=useState(()=>sessionStorage.getItem('ym-panel')||'general')
  useEffect(()=>{sessionStorage.removeItem('ym-panel')},[])
  return <section className="center-col glass yp-settings" aria-label="偏好设置">
    <div className="panel-head">
      <Icon name="settings" size={17}/>偏好设置
      <span className="spacer"/>
      <button className="btn sm ghost" type="button" onClick={() => useApp.getState().setTab('chat')}>
        <Icon name="chevronLeft" size={14}/>返回聊天
      </button>
    </div>
    <div className="yp-scroll" key={panel}>
      <div className="ym-tabs"><div className="ym-segments" role="group" aria-label="设置分区">
        {[['general','外观与对话','settings'],['voice','语音与口型','volume'],['desktop','舞台与面捕','desktop']].map(([key,label,icon])=>
          <button type="button" key={key} aria-pressed={panel===key} onClick={()=>select(key)}><Icon name={icon} size={15}/>{label}</button>)}
      </div></div>
      <div className="yp-layout">
        {panel==='voice'?<Voice/>:panel==='desktop'?<><div className="yp-column"><Stage/></div><DesktopSettings/></>:
        <><div className="yp-column"><Appearance/></div><div className="yp-column"><ProviderPicker/><QuickReplies/></div></>}
      </div>
    </div>
  </section>
}
