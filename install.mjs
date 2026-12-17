import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = dirname(fileURLToPath(import.meta.url))
const name = 'dsh-yumechat'
const payload = ['package.json', 'cordis.patch.yml', 'index.mjs', 'client.js', 'web', 'desktop.mjs', 'desktop', 'speech.mjs', 'speech', 'face.mjs', 'NOTICE.md', 'THIRD-PARTY.md', 'LICENSE']
const required = ['package.json','client.js','index.mjs','web/index.html','web/app.js','web/desktop.html',
  'web/desktop.js','web/camera.html','web/camera.js','desktop.mjs','face.mjs','speech.mjs','speech/edge-client.cjs',
  'desktop/Widget.cs','desktop/webview2/Microsoft.Web.WebView2.Core.dll','desktop/webview2/Microsoft.Web.WebView2.Wpf.dll',
  'desktop/webview2/WebView2Loader.dll','web/runtime/mediapipe/vision_wasm_internal.wasm','web/runtime/mediapipe/vision_wasm_nosimd_internal.wasm']
const backupFiles = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']
const desktop = 'DeepSeek Harness.exe'
class SetupIssue extends Error {}

function isFile(path) {
  return lstatSync(path, { throwIfNoEntry: false })?.isFile()
}

function copyPayload(from, to) {
  const item = lstatSync(from)
  if (item.isFile()) return copyFileSync(from, to)
  if (!item.isDirectory()) throw new SetupIssue('安装包包含外部链接或特殊文件，请重新解压发行包。')
  mkdirSync(to)
  for (const file of readdirSync(from)) copyPayload(join(from, file), join(to, file))
}

function profileHome() {
  const value = process.env.DSH_HOME?.trim()
  if (!value) return join(homedir(), '.dsh')
  if (value === '~') return homedir()
  if (/^~[\\/]/.test(value)) return resolve(homedir(), value.slice(2))
  return resolve(value)
}

function install() {
  if (process.platform !== 'win32') throw new SetupIssue('请在 Windows 桌面版上运行 Install.cmd。')
  const exe = process.env.YUME_DSH_EXE || process.execPath
  const cli = join(dirname(exe), 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd')
  if (!isAbsolute(exe) || basename(exe).toLowerCase() !== desktop.toLowerCase() || !isFile(exe) || !isFile(cli)) {
    throw new SetupIssue('请双击 Install.cmd 自动定位桌面版，或把 YUME_DSH_EXE 设为 DeepSeek Harness.exe 的完整路径。')
  }
  if (!process.env.LOCALAPPDATA || !isAbsolute(process.env.LOCALAPPDATA)) throw new SetupIssue('无法定位本机应用程序目录。')
  const pkg = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
  if (pkg.name !== name || !payload.every(file => existsSync(join(source, file))) || !required.every(file => isFile(join(source,file)))) {
    throw new SetupIssue('未找到完整的 YumeChat 工作台。请解压已构建的桌面插件发行包后重试。')
  }

  // Keep linked pnpm packages available after the user removes the extracted ZIP.
  // A new destination per installation also keeps the previous version available.
  const root = join(process.env.LOCALAPPDATA, 'YumeChat', 'Harness')
  const releases = join(root, 'packages')
  const backups = join(root, 'backups')
  const home = profileHome()
  const profile = join(home, 'profiles', 'desktop')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-'
  mkdirSync(releases, { recursive: true })
  mkdirSync(backups, { recursive: true })
  const target = mkdtempSync(join(releases, stamp))
  console.log('正在准备 YumeChat 桌面插件 ' + pkg.version + '。')
  for (const item of payload) copyPayload(join(source, item), join(target, item))

  const backup = mkdtempSync(join(backups, stamp))
  let count = 0
  for (const file of backupFiles) {
    const path = join(profile, file)
    if (!existsSync(path)) continue
    if (!isFile(path)) throw new SetupIssue('依赖清单不是普通文件，已中止安装。')
    copyFileSync(path, join(backup, file))
    count++
  }
  if (count) console.log('已备份 ' + count + ' 份桌面依赖文件到 %LOCALAPPDATA%\\YumeChat\\Harness\\backups\\' + basename(backup))
  else console.log('桌面配置中尚无可备份的依赖文件。')

  // dsh.cmd forwards arguments to the installation's own Electron and pnpm.
  // No shell interpolation of user-controlled paths or output of profile data.
  console.log('正在通过 DeepSeek Harness 安装到 desktop，请稍候。')
  const result = spawnSync(join(process.env.SystemRoot, 'System32', 'cmd.exe'),
    ['/d', '/v:off', '/s', '/c', '""%YUME_CLI%" plugin --profile desktop add "%YUME_PACKAGE%" --ignore-scripts"'], {
      cwd: root,
      env: { ...process.env, DSH_HOME: home, YUME_CLI: cli, YUME_PACKAGE: target },
      windowsHide: true,
      windowsVerbatimArguments: true,
      stdio: 'ignore'
    })
  if (result.error || result.status !== 0) {
    throw new SetupIssue('桌面插件安装失败，请检查 Harness 版本、网络与目录权限。备份和插件副本已保留。')
  }
  const installed = join(profile, 'node_modules', name)
  for (const file of required) {
    if (!isFile(join(installed, file)) ||
        !readFileSync(join(installed, file)).equals(readFileSync(join(target, file)))) {
      throw new SetupIssue('安装命令已结束，但未能确认桌面插件版本，请在 Harness 插件管理器中检查 dsh-yumechat。')
    }
  }
  console.log('安装成功。请完全退出并重新启动 DeepSeek Harness，打开 YumeChat 工作台。')
  console.log('请保留 %LOCALAPPDATA%\\YumeChat\\Harness\\packages 中的插件副本。')
}

try { install() } catch (error) {
  console.error(error instanceof SetupIssue ? error.message : '安装中断。请检查安装包完整性、磁盘空间与本地目录权限。')
  process.exitCode = 1
}
