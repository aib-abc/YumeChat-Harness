import { request } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import client from './speech/edge-client.cjs'

const MAX_REQUEST = 64 * 1024
const MAX_AUDIO = 24 * 1024 * 1024
let running = 0

class SpeechError extends Error {
  constructor(status, message, transient = false) {
    super(message)
    this.status = status
    this.transient = transient
  }
}

const number = (value, fallback, min, max) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
const bad = message => new SpeechError(400, message)
const large = () => new SpeechError(413, '请求过大，请分段朗读。')
const invalidAudio = () => new SpeechError(502, '语音服务未返回可播放的音频。')
const timeout = () => new SpeechError(504, '语音合成超时，请检查连接。', true)

async function readPayload(req, signal) {
  if (Number(req.headers['content-length']) > MAX_REQUEST) throw large()
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(10000)])
  const raw = await new Promise((resolve, reject) => {
    const parts = []
    let size = 0
    function done(error) {
      req.off('data', chunk)
      req.off('end', end)
      req.off('error', failed)
      req.off('aborted', failed)
      deadline.removeEventListener('abort', failed)
      if (error) reject(error)
      else resolve(Buffer.concat(parts))
    }
    function chunk(part) {
      size += part.length
      if (size > MAX_REQUEST) return done(large())
      parts.push(part)
    }
    const end = () => done()
    const failed = () => done(new SpeechError(408, '语音请求已中断。'))
    req.on('data', chunk).once('end', end).once('error', failed).once('aborted', failed)
    deadline.addEventListener('abort', failed, { once: true })
    if (deadline.aborted || req.aborted) failed()
  })
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) }
  catch { throw bad('语音请求格式不正确。') }
}

async function audioBytes(stream, limit = MAX_AUDIO) {
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > limit) throw invalidAudio()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

const defaults = { zh: 'zh-CN-XiaoxiaoNeural', ja: 'ja-JP-NanamiNeural', en: 'en-US-AriaNeural' }
function edgeVoice(name, language, text) {
  if (!name || name === 'auto') {
    if (Object.hasOwn(defaults, language)) return defaults[language]
    return /[\u3040-\u30ff]/u.test(text) ? defaults.ja : /\p{Script=Han}/u.test(text) ? defaults.zh : defaults.en
  }
  if (typeof name !== 'string' || !/^(?:zh|ja|en)-[A-Z]{2}-(?:[a-z]{2,16}-)?[A-Za-z0-9]{1,60}Neural$/.test(name)) {
    throw bad('请选择有效的中文、日语或英语 Edge 音色。')
  }
  return name
}

const escapeXml = text => text.replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])
const signed = value => (value < 0 ? '' : '+') + Math.round(value)

async function edge(text, voice, cfg, signal) {
  const name = edgeVoice(cfg.edgeVoice, voice.textLang, text)
  // Every attempt is a fresh session. The maintained client handles one documented
  // server-Date clock correction during the handshake. No downloaded code or profile.
  const tts = new client.MsEdgeTTS({ enableLogger: false, connectionTimeoutMs: 10000, synthesisTimeoutMs: 25000 })
  const close = () => tts.close()
  signal.addEventListener('abort', close, { once: true })
  try {
    await tts.setMetadata(name, 'audio-24khz-48kbitrate-mono-mp3')
    signal.throwIfAborted()
    const { audioStream } = tts.toStream(escapeXml(text), {
      rate: signed(number(cfg.edgeRate, 0, -95, 100)) + '%',
      pitch: signed(number(cfg.edgePitch, 0, -100, 100)) + 'Hz'
    })
    const bytes = await audioBytes(audioStream)
    if (bytes.length < 32 || (bytes.toString('ascii', 0, 3) !== 'ID3' && !(bytes[0] === 255 && (bytes[1] & 224) === 224))) {
      throw invalidAudio()
    }
    return { bytes, type: 'audio/mpeg' }
  } catch (error) {
    if (error instanceof SpeechError) throw error
    // Never echo upstream messages. They can contain connection details or request text.
    if (/\b(?:400|401|403|429)\b/.test(error?.message || '')) {
      throw new SpeechError(503, 'Edge 暂未接受请求，请稍后再试。')
    }
    throw new SpeechError(502, 'Edge 语音连接失败，请检查网络后重试。', true)
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
}

function localTarget(cfg) {
  // No URL parser coercion, host lookups, proxy settings, redirects or arbitrary paths.
  const match = typeof cfg.baseUrl === 'string' &&
    /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})(?:\/tts)?\/?$/i.exec(cfg.baseUrl)
  if (!match || +match[2] < 1024 || +match[2] > 65535) {
    throw bad('请填写本机 HTTP 地址和端口，例如 http://127.0.0.1:9880。')
  }
  if (cfg.mode !== undefined && cfg.mode !== 'v2') throw bad('请使用 GPT-SoVITS 的 api_v2.py 接口。')
  return { hostname: match[1] === '[::1]' ? '::1' : '127.0.0.1', port: +match[2] }
}

function gptBody(text, voice) {
  const ref = typeof voice.referWavPath === 'string' && voice.referWavPath.trim()
  // Only the local engine may open a reference. No SMB paths, URI schemes or device paths.
  if (!ref || ref.length > 2048 || /[\u0000-\u001f]/.test(ref) || /^[\\/]{2}/.test(ref) ||
    ref.replace(/^[A-Za-z]:[\\/]/, '').includes(':') || !/\.(?:wav|flac|mp3|ogg|m4a|aac|opus)$/i.test(ref)) {
    throw bad('请填写本机参考音频文件路径。')
  }
  const { promptLang = 'zh', textLang = 'zh', promptText = '' } = voice
  if (![promptLang, textLang].every(lang => ['zh', 'ja', 'en', 'auto', 'all_zh', 'all_ja'].includes(lang)) ||
    typeof promptText !== 'string' || promptText.length > 3000) throw bad('请检查参考文本与语种。')
  return JSON.stringify({
    text, text_lang: textLang, ref_audio_path: ref, prompt_text: promptText, prompt_lang: promptLang,
    speed_factor: number(voice.speed, 1, .5, 2), top_k: Math.round(number(voice.topK, 5, 1, 100)),
    top_p: number(voice.topP, 1, .01, 1), temperature: number(voice.temperature, 1, .01, 2),
    text_split_method: 'cut5', media_type: 'wav', streaming_mode: false
  })
}

async function gpt(text, voice, cfg, signal, probe) {
  const endpoint = localTarget(cfg)
  const body = probe ? null : gptBody(text, voice)
  const started = performance.now()
  const res = await new Promise((resolve, reject) => {
    const req = request({
      ...endpoint, path: '/tts', method: probe ? 'GET' : 'POST', agent: false, signal,
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}
    }, resolve)
    req.once('error', reject)
    req.end(body)
  })
  try {
    if (probe) {
      // api_v2.py validates required inputs before synthesis. No text or reference path
      // is sent when testing the service. Recognise only this endpoint's validation reply.
      const answer = (await audioBytes(res, 8192)).toString('utf8')
      if (![400, 422].includes(res.statusCode) ||
        !/text(?:_lang)? is required|ref_audio_path is required|prompt_lang is required|"loc"\s*:\s*\[\s*"query"\s*,\s*"text"/i.test(answer)) {
        throw new SpeechError(502, '未识别到本机 GPT-SoVITS v2 语音接口。')
      }
      return { type: 'application/json; charset=utf-8', bytes: Buffer.from(JSON.stringify({
        ok: true, ms: Math.round(performance.now() - started), message: '已连接本机 GPT-SoVITS v2。'
      })) }
    }
    if (res.statusCode !== 200) {
      throw new SpeechError(502, '本机服务合成失败，请检查参考音频、语种和权重。', [502, 503, 504].includes(res.statusCode))
    }
    if (Number(res.headers['content-length']) > MAX_AUDIO) throw invalidAudio()
    const bytes = await audioBytes(res)
    if (bytes.length <= 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
      bytes.toString('ascii', 8, 12) !== 'WAVE' || bytes.readUInt32LE(4) + 8 > bytes.length ||
      !bytes.includes('fmt ', 12) || !bytes.includes('data', 20)) throw invalidAudio()
    return { bytes, type: 'audio/wav' }
  } finally { res.destroy() }
}

async function synthesize(input, signal) {
  if (!isObject(input) || !isObject(input.cfg) ||
    !['edge', 'gpt-sovits'].includes(input.cfg.engine)) throw bad('请选择语音服务。')
  const { cfg, voice = {}, probe = false } = input
  if (!isObject(voice) || typeof probe !== 'boolean' || (probe && cfg.engine !== 'gpt-sovits')) throw bad('请求参数不正确。')
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  if (!probe && (!text || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(text) ||
    !text.isWellFormed())) throw bad('请输入有效的朗读文本。')
  if (Array.from(text).length > 3000) throw large()
  const cloud = cfg.engine === 'edge'
  const retries = probe ? 0 : Math.trunc(number(cfg.timeoutRetry, 1, 0, 2))
  const budget = probe ? 3500 : Math.trunc(number(cfg.timeoutMs, 60000, 1000, 90000))
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(budget)])
  for (let attempt = 0; ; attempt++) {
    try {
      deadline.throwIfAborted()
      return cloud ? await edge(text, voice, cfg, deadline) : await gpt(text, voice, cfg, deadline, probe)
    } catch (error) {
      if (deadline.aborted) throw timeout()
      const failure = error instanceof SpeechError ? error :
        new SpeechError(502, '无法连接本机 GPT-SoVITS，请检查服务和端口。', true)
      if (!failure.transient || attempt >= retries) throw failure
      await sleep(250 * 2 ** attempt, undefined, { signal: deadline }).catch(() => { throw timeout() })
    }
  }
}

// The host first validates its authenticated local owner. Never send a failed request
// to the other engine, and never cache or log request text or returned audio here.
export async function handleSpeech(req, res, signal) {
  const stopped = new AbortController()
  const abort = () => stopped.abort()
  const active = signal ? AbortSignal.any([stopped.signal, signal]) : stopped.signal
  const send = (status, type, body) => {
    if (res.destroyed || res.writableEnded) return
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body), 'X-Content-Type-Options': 'nosniff' })
    res.end(body)
  }
  res.once('close', abort)
  try {
    if (req.method !== 'POST') throw new SpeechError(405, '请使用 POST 请求。')
    if (req.headers['x-yumechat'] !== 'speech' ||
      !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw new SpeechError(403, '无效的语音请求。')
    const payload = await readPayload(req, active)
    if (running >= 6) throw new SpeechError(429, '语音任务较多，请稍后重试。')
    running++
    try {
      const { bytes, type } = await synthesize(payload, active)
      active.throwIfAborted()
      send(200, type, bytes)
    } finally { running-- }
  } catch (error) {
    if (!req.complete && !req.destroyed) req.resume()
    const failure = active.aborted ? new SpeechError(503, '语音请求已停止。') :
      error instanceof SpeechError ? error : new SpeechError(502, '语音合成失败，请重试。')
    send(failure.status, 'text/plain; charset=utf-8', failure.message)
  } finally { res.off('close', abort) }
}
