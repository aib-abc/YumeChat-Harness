// 用已安装的公开 CLI 包启动独立 profile，测试真实插件安装、命令注册和卸载。
import assert from 'node:assert/strict'
import childProcess, { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { mock } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const bin = process.argv[2] && resolve(process.argv[2])
assert.ok(process.platform === 'win32' && bin && existsSync(bin),
  '在 Windows 上运行 node test/harness.mjs <@deepseek-ai/dsh/lib/bin.js 的路径>')
const project = dirname(dirname(fileURLToPath(import.meta.url)))
const temp = mkdtempSync(join(tmpdir(), 'yume-test-'))
const plugin = join(temp, 'YumeChat & Plugin')
const env = {
  SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, PATHEXT: process.env.PATHEXT,
  Path: temp + ';' + process.env.Path, USERPROFILE: temp, HOME: temp, TEMP: temp, TMP: temp,
  APPDATA: temp, LOCALAPPDATA: temp, DSH_HOME: join(temp, 'dsh'),
  NPM_CONFIG_USERCONFIG: join(temp, 'user.ini'), NPM_CONFIG_GLOBALCONFIG: join(temp, 'global.ini'),
  YUME_TEST_BIN: bin, YUME_TEST_NODE: process.execPath, CI: '1',
}

function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: plugin, env, encoding: 'utf8', timeout: 60000, windowsHide: true })
  assert.equal(result.status, 0, result.stderr || result.error?.message)
  return result.stdout
}

try {
  mkdirSync(plugin)
  for (const file of ['package.json', 'cordis.patch.yml', 'launcher.mjs', 'index.mjs', 'install.mjs']) {
    copyFileSync(join(project, file), join(plugin, file))
  }
  const client = join(temp, 'YumeChat.exe')
  writeFileSync(client, 'placeholder')
  writeFileSync(join(temp, 'dsh.cmd'), '@echo off\r\n"%YUME_TEST_NODE%" "%YUME_TEST_BIN%" %*\r\n')
  console.log('DeepSeek Harness', run([bin, '--version']).trim())
  run(['install.mjs'])
  const profile = join(env.DSH_HOME, 'profiles', 'web')
  const entry = createRequire(join(profile, 'package.json')).resolve('dsh-yumechat')
  const cli = createRequire(bin)
  const { Context } = await import(pathToFileURL(cli.resolve('@deepseek-ai/cordis')))
  const base = createRequire(cli.resolve('@deepseek-ai/dsh-base'))
  const { CommandRuntime } = await import(pathToFileURL(base.resolve('@deepseek-ai/dsh-commands')))
  const ctx = new Context()
  const runtime = await ctx.plugin(CommandRuntime)
  const module = await import(pathToFileURL(entry))
  const owner = await ctx.plugin(module)
  const history = []
  const agent = { session: { append(type, data) { history.push({ type, data }) } } }
  const exec = async text => (await ctx.commands.execute(agent, '/yume' + text, [], new AbortController().signal)).result
  const opened = []
  process.env.YUMECHAT_EXE = client
  mock.method(childProcess, 'spawn', (file, args, options) => {
    assert.equal(file, client)
    assert.equal(args.length, 1)
    assert.equal(options.shell, false)
    opened.push(args[0])
    const proc = new EventEmitter()
    proc.unref = () => {}
    queueMicrotask(() => proc.emit('spawn'))
    return proc
  })
  syncBuiltinESMExports()
  assert.equal((await exec(' check')).kind, 'success')
  assert.equal((await exec(' help')).kind, 'success')
  assert.equal((await exec(' private-message')).kind, 'error')
  assert.deepEqual(opened, [])
  const pages = {
    '': 'chat', ' 舞台': 'live2d', ' 教学': 'teach', ' 分镜': 'storyboard',
    ' 角色': 'characters', ' 模型': 'models', ' 智能体': 'agent', ' HTML': 'scenes', ' 设置': 'settings',
  }
  for (const [alias, id] of Object.entries(pages)) {
    for (const text of [alias, ' ' + id]) assert.equal((await exec(text)).kind, 'success')
    assert.deepEqual(opened.splice(0), ['--yume-open=' + id, '--yume-open=' + id])
  }
  assert.equal(history.length, 42)
  assert.ok(!history.some(({ data }) => Object.hasOwn(data, 'args')))
  assert.doesNotMatch(JSON.stringify(history), /private-message/)
  await owner.dispose()
  assert.equal(ctx.commands.find(agent, 'yume'), undefined)
  const reloaded = await ctx.plugin(module)
  assert.equal((await exec(' help')).kind, 'success')
  await reloaded.dispose()
  await runtime.dispose()
  mock.restoreAll()
  syncBuiltinESMExports()
  run([bin, 'plugin', '--profile', 'web', 'remove', 'dsh-yumechat'])
  assert.doesNotMatch(run([bin, '--profile', 'web', '--dump-config']), /command-yumechat/)
  console.log('安装、分发、隐私、重载和卸载测试通过。')
} finally {
  mock.restoreAll()
  syncBuiltinESMExports()
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
}
