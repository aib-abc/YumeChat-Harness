import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Readable } from 'node:stream'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { handleSpeech } from '../speech.mjs'
import client from '../speech/edge-client.cjs'

const samples = [
  ['zh', 'zh-CN-XiaoxiaoNeural', '你好，春风吹过。'],
  ['ja', 'ja-JP-NanamiNeural', 'こんにちは。春の風です。'],
  ['en', 'en-US-AriaNeural', 'Hello. A soft breeze is blowing.']
]
const makeWav = () => {
  const data = Buffer.alloc(364)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(16000, 24)
  data.writeUInt32LE(32000, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  return data
}
const voice = { referWavPath: 'C:\\voices\\sample.wav', promptText: '示例', promptLang: 'zh', speed: 1.1 }
const cfg = { engine: 'edge', edgeVoice: 'auto', timeoutRetry: 0 }

async function listen(t, handler) {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  return 'http://127.0.0.1:' + server.address().port
}
async function host(t, signal) {
  const base = await listen(t, (req, res) => handleSpeech(req, res, signal))
  return (input, options = {}) => fetch(base + '/yumechat/speech', {
    method: 'POST', headers: { 'x-yumechat': 'speech', 'Content-Type': 'application/json' },
    body: typeof input === 'string' ? input : JSON.stringify(input), ...options
  })
}

test('static speech dependency is pinned and limited to the streaming client', () => {
  const bundle = readFileSync(new URL('../speech/edge-client.cjs', import.meta.url))
  assert.equal(createHash('sha256').update(bundle).digest('hex'), '3aab02c85ee2030cab16395edf3f5fc3b911154d3d9fbf167336aa0ca256794d')
  assert.equal(client.MsEdgeTTS.prototype.getVoices, undefined)
  assert.equal(client.MsEdgeTTS.prototype.toFile, undefined)
  assert.equal(/console\.|eval\(|child_process|axios|require\(["']fs/.test(bundle.toString()), false)
})

test('invalid requests fail before any outbound speech call', async t => {
  const send = await host(t)
  assert.equal((await send(undefined, { method: 'GET' })).status, 405)
  assert.equal((await send({}, { headers: { 'content-type': 'application/json' } })).status, 403)
  assert.equal((await send('bad json')).status, 400)
  assert.equal((await send({ text: 'a'.repeat(66000), cfg })).status, 413)
  assert.equal((await send({ text: 'a'.repeat(3001), cfg })).status, 413)
  for (const input of [{}, null, { cfg, text: ' ' }, { cfg, text: '\ud800' }, { cfg, probe: true },
    { cfg: { ...cfg, engine: 'unknown' }, text: 'test' },
    { cfg: { ...cfg, edgeVoice: 'en-US-X"><audio src="x" />' }, text: 'test' }]) {
    assert.equal((await send(input)).status, 400)
  }
})

test('GPT endpoint accepts only an exact HTTP loopback /tts path and local references', async t => {
  const send = await host(t)
  const cfg = { engine: 'gpt-sovits', mode: 'v2', baseUrl: 'http://127.0.0.1:9880', timeoutRetry: 0 }
  for (const baseUrl of [
    'https://127.0.0.1:9880', 'http://0.0.0.0:9880', 'http://127.1:9880', 'http://2130706433:9880',
    'http://localhost.local:9880', 'http://localhost:22', 'http://localhost:99999', 'http://localhost:9880/control',
    'http://[::ffff:127.0.0.1]:9880', 'http://127.0.0.1:9880@other.example:9880', 'http://other.example@localhost:9880',
    'http://127.0.0.1:9880/tts?x=y', 'http://127.0.0.1:9880/%2e%2e/tts', 'file:///tts'
  ]) {
    assert.equal((await send({ probe: true, cfg: { ...cfg, baseUrl } })).status, 400)
  }
  for (const referWavPath of ['', '\\\\host\\share\\a.wav', '//host/x.wav', 'https://example.org/a.wav', 'a.txt', 'file:///a.wav']) {
    assert.equal((await send({ text: 'test', cfg, voice: { ...voice, referWavPath } })).status, 400)
  }
  assert.equal((await send({ probe: true, cfg: { ...cfg, mode: 'legacy' } })).status, 400)
})

test('GPT probe sends no body and synthesis maps Chinese, Japanese and English to v2', async t => {
  const received = []
  const wav = makeWav()
  const baseUrl = await listen(t, async (req, res) => {
    let body = ''
    req.setEncoding('utf8')
    for await (const part of req) body += part
    received.push({ path: req.url, method: req.method, body })
    if (req.method === 'GET') {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ message: 'text is required' }))
    } else {
      res.writeHead(200, { 'Content-Type': 'audio/wav' })
      res.end(wav)
    }
  })
  const send = await host(t)
  const cfg = { engine: 'gpt-sovits', mode: 'v2', baseUrl: baseUrl.replace('127.0.0.1', 'localhost') + '/tts/' }
  const result = await send({ probe: true, cfg, text: 'must not be sent', voice })
  assert.equal(result.status, 200)
  assert.equal((await result.json()).ok, true)
  assert.deepEqual(received[0], { path: '/tts', method: 'GET', body: '' })
  for (const [lang, , text] of samples) {
    const reply = await send({ text, cfg, voice: { ...voice, textLang: lang, untrusted: 'discard' } })
    assert.equal(reply.status, 200)
    assert.equal(reply.headers.get('cache-control'), 'no-store')
    assert.equal(reply.headers.get('content-type'), 'audio/wav')
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()), wav)
    const request = received.at(-1)
    assert.equal(request.method, 'POST')
    assert.equal(request.path, '/tts')
    const data = JSON.parse(request.body)
    assert.equal(data.text_lang, lang)
    assert.equal(data.text, text)
    assert.equal(data.ref_audio_path, voice.referWavPath)
    assert.equal(data.speed_factor, voice.speed)
    assert.equal(data.streaming_mode, false)
    assert.equal(data.media_type, 'wav')
    assert.equal(data.untrusted, undefined)
  }
})

test('GPT redirects are rejected and malformed responses do not expose upstream text', async t => {
  let leaked = false
  const target = await listen(t, (_, res) => { leaked = true; res.end() })
  const send = await host(t)
  for (const status of [307, 200, 400]) {
    const baseUrl = await listen(t, (_, res) => {
      res.writeHead(status, { Location: target, 'Content-Type': 'audio/wav' })
      res.end('private upstream payload')
    })
    const response = await send({ text: 'private', voice, cfg: { engine: 'gpt-sovits', baseUrl } })
    assert.equal(response.status, 502)
    assert.doesNotMatch(await response.text(), /private/)
  }
  assert.equal(leaked, false)
})

test('Edge selects supported voices, escapes XML and retries a transient failure on a new session', async t => {
  const sessions = new Set()
  const requests = []
  const mp3 = Buffer.alloc(512, 0)
  mp3.set([255, 243, 100])
  const proto = client.MsEdgeTTS.prototype
  t.mock.method(proto, 'setMetadata', async function (name, type) {
    sessions.add(this)
    if (sessions.size === 1) throw new Error('network lost')
    this.meta = { name, type }
  })
  t.mock.method(proto, 'toStream', function (text, prosody) {
    requests.push({ text, prosody, ...this.meta })
    return { audioStream: Readable.from([mp3]) }
  })
  const send = await host(t)
  for (const [lang, name, text] of samples) {
    const reply = await send({ cfg: { ...cfg, timeoutRetry: 1, edgeRate: -5, edgePitch: 4 },
      voice: { textLang: lang }, text: text + ' <speak> & 1' })
    assert.equal(reply.headers.get('content-type'), 'audio/mpeg')
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()), mp3)
    assert.deepEqual(requests.at(-1), { name, type: 'audio-24khz-48kbitrate-mono-mp3',
      text: text + ' &lt;speak&gt; &amp; 1', prosody: { rate: '-5%', pitch: '+4Hz' } })
  }
  assert.equal(sessions.size, 4)
})

test('a rejected Edge handshake is not retried by the wrapper or sent to another engine', async t => {
  const call = t.mock.method(client.MsEdgeTTS.prototype, 'setMetadata', async () => { throw Error('403 private text') })
  const send = await host(t)
  const response = await send({ cfg: { ...cfg, timeoutRetry: 2 }, text: 'sensitive' })
  assert.equal(response.status, 503)
  assert.doesNotMatch(await response.text(), /private|sensitive/)
  assert.equal(call.mock.callCount(), 1)
})

test('host shutdown interrupts active local synthesis', { timeout: 5000 }, async t => {
  const shutdown = new AbortController()
  const send = await host(t, shutdown.signal)
  const baseUrl = await listen(t, () => shutdown.abort())
  const reply = await send({ text: 'test', voice, cfg: { engine: 'gpt-sovits', baseUrl } })
  assert.equal(reply.status, 503)
})

test('optional live Edge integration with three fixed test sentences', {
  skip: process.env.YUMECHAT_TEST_EDGE !== '1', timeout: 90000
}, async t => {
  const send = await host(t)
  for (const [, edgeVoice, text] of samples) {
    const result = await send({ cfg: { ...cfg, edgeVoice, timeoutMs: 24000, timeoutRetry: 1 }, text })
    assert.equal(result.status, 200)
    assert.equal(result.headers.get('content-type'), 'audio/mpeg')
    assert.ok((await result.arrayBuffer()).byteLength > 1500)
  }
})
