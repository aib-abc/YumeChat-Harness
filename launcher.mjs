import { spawn } from 'node:child_process'
import { lstat } from 'node:fs/promises'
import { win32 as path } from 'node:path'
import { fileURLToPath } from 'node:url'

const exe = 'YumeChat.exe'
const here = path.dirname(fileURLToPath(import.meta.url))

// 不搜索当前工作目录或 PATH。显式配置有误时停止，避免意外启动其他副本。
export function candidates(env, directory = here) {
  if (env.YUMECHAT_EXE) return [env.YUMECHAT_EXE]
  return [
    path.join(directory, exe),
    path.join(directory, '..', exe),
    ...(env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, 'Programs', 'YumeChat', exe)] : []),
    ...(env.ProgramFiles ? [path.join(env.ProgramFiles, 'YumeChat', exe)] : []),
  ]
}

export function validPath(file) {
  return /^[a-z]:[\\/][^:*?"<>|\u0000-\u001f]+$/i.test(file)
    && path.basename(file).toLowerCase() === 'yumechat.exe'
    && !file.endsWith('\\') && !file.endsWith('/')
}

export async function findClient(env = process.env, directory = here) {
  for (const file of candidates(env, directory)) {
    if (!validPath(file)) continue
    try {
      if ((await lstat(file)).isFile()) return path.normalize(file)
    } catch {
      // 不在命令输出中透露本地路径或系统错误详情。
    }
  }
  return null
}

// 仅保留桌面应用需要的系统变量，避免继承 Harness 令牌和 Electron 启动开关。
export function desktopEnvironment(env) {
  const names = [
    'SystemRoot', 'WINDIR', 'ComSpec', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE',
    'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PUBLIC', 'HOMEDRIVE', 'HOMEPATH',
    'ProgramFiles', 'ProgramFiles(x86)', 'CommonProgramFiles', 'SystemDrive',
    'USERNAME', 'USERDOMAIN', 'COMPUTERNAME', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE',
  ]
  return Object.fromEntries(names.filter(key => env[key]).map(key => [key, env[key]]))
}

export function requestOpen(file, page, launch = spawn) {
  return new Promise((resolve, reject) => {
    const child = launch(file, [`--yume-open=${page}`], {
      cwd: path.dirname(file),
      env: desktopEnvironment(process.env),
      detached: true,
      stdio: 'ignore',
      shell: false,
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
