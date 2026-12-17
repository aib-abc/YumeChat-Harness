import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { apply, inject } from '../index.mjs'
import { candidates, desktopEnvironment, requestOpen, validPath } from '../launcher.mjs'

function command() {
  let current
  apply({ commands: { register(definition) { current = definition } } })
  return current
}

test('命令由用户触发，关闭参数记录和附件', async () => {
  const cmd = command()
  assert.deepEqual(inject, ['commands'])
  assert.equal(cmd.name, 'yume')
  assert.equal(cmd.recordInput, false)
  assert.ok(!cmd.input.attachments)
  const help = await cmd.handler({ rawInput: ' HELP ' })
  assert.equal(help.kind, 'success')
  assert.match(help.text, /storyboard/)
  assert.match(help.text, /HTML/)
})

test('拒绝多余参数、私密文本和未知页面，不在错误里回显', async () => {
  const cmd = command()
  const signal = new AbortController().signal
  for (const rawInput of ['check extra', 'chat --test', 'hi\nchat', 'constructor', '__proto__', '私人文本']) {
    const result = await cmd.handler({ rawInput, signal })
    assert.equal(result.kind, 'error')
    assert.ok(!result.text.includes(rawInput))
  }
  const cancelled = await cmd.handler({ rawInput: '分镜', signal: AbortSignal.abort() })
  assert.equal(cancelled.kind, 'error')
})

test('仅接受本地磁盘中名为 YumeChat.exe 的完整路径', () => {
  assert.ok(validPath('D:/应用 & test/YumeChat.exe'))
  for (const bad of [
    'YumeChat.exe', './YumeChat.exe', 'D:YumeChat.exe', '//server/share/YumeChat.exe',
    'D:/a/Other.exe', 'D:/a/YumeChat.exe/', 'D:/a.exe:/YumeChat.exe', 'D:/a/YumeChat.exe --flag',
  ]) assert.ok(!validPath(bad), bad)
  assert.deepEqual(candidates({ YUMECHAT_EXE: 'invalid' }), ['invalid'])
  assert.deepEqual(candidates({}, 'D:/apps/plugin'), ['D:\\apps\\plugin\\YumeChat.exe', 'D:\\apps\\YumeChat.exe'])
})

test('桌面进程不接收 Harness 令牌、密钥和 Node 注入选项', () => {
  const child = desktopEnvironment({
    APPDATA: 'data', YUMECHAT_EXE: 'ignore', EXAMPLE_API_KEY: 'example', DSH_TOKEN: 'example',
    NODE_OPTIONS: '--test', ELECTRON_RUN_AS_NODE: '1',
  })
  assert.deepEqual(child, { APPDATA: 'data' })
})

test('向原生 EXE 传递单个页面参数，无 shell，收到 spawn 后解除引用', async () => {
  const file = 'D:\\应用 & test\\YumeChat.exe'
  let detached = false
  await requestOpen(file, 'storyboard', (program, args, options) => {
    assert.equal(program, file)
    assert.deepEqual(args, ['--yume-open=storyboard'])
    assert.equal(options.cwd, 'D:\\应用 & test')
    assert.equal(options.shell, false)
    assert.equal(options.stdio, 'ignore')
    assert.equal(options.detached, true)
    const child = new EventEmitter()
    child.unref = () => { detached = true }
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  assert.ok(detached)
})

test('系统拒绝启动时报告失败', async () => {
  const blocked = new Error('blocked')
  await assert.rejects(requestOpen('C:/YumeChat.exe', 'chat', () => {
    const child = new EventEmitter()
    queueMicrotask(() => child.emit('error', blocked))
    return child
  }), blocked)
})
