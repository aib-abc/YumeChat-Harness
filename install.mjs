import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { findClient } from './launcher.mjs'

const directory = dirname(fileURLToPath(import.meta.url))

// Windows 上的 npm 命令通常是 .cmd。命令行保持固定，路径仅作为带引号的环境变量传递。
function dsh(command) {
  const result = spawnSync(join(process.env.SystemRoot, 'System32', 'cmd.exe'),
    ['/d', '/v:off', '/s', '/c', `"dsh ${command}"`], {
      cwd: process.env.SystemRoot,
      env: { ...process.env, YUME_PLUGIN_DIR: directory },
      encoding: 'utf8',
      windowsHide: true,
      windowsVerbatimArguments: true,
      maxBuffer: 16 * 1024 * 1024,
    })
  // 组合后的配置可能包含用户信息，始终只返回校验结果。
  return {
    ok: result.status === 0,
    enabled: /^\s*- id: ['"]?command-yumechat['"]?\s*$/m.test(result.stdout || ''),
  }
}

async function install() {
  if (process.platform !== 'win32') throw new Error('请在 Windows 上安装。')
  if (!await findClient()) {
    throw new Error('未找到 YumeChat.exe。请将插件目录放到客户端旁边，或设置 YUMECHAT_EXE 后重试。')
  }
  console.log('已找到 YumeChat.exe。正在检查 DeepSeek Harness 的 web 配置。')
  const inspect = '--profile web --dump-config'
  if (!dsh(inspect).ok) throw new Error('无法检查 web 配置。请检查 dsh --version 和 web 配置后重试。')
  if (!dsh('plugin --profile web add "%YUME_PLUGIN_DIR%"').ok) {
    throw new Error('安装失败。请检查 pnpm 和 Harness 版本，按 README 中的手动安装步骤排查。')
  }
  const check = dsh(inspect)
  if (!check.ok || !check.enabled) {
    throw new Error('未能确认命令已注册。请检查 web 插件管理页中 dsh-yumechat 是否已启用。')
  }
  console.log('已在 web 配置中找到 dsh-yumechat。请保留本目录，重启 dsh web 后输入 /yume check。')
}

install().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
