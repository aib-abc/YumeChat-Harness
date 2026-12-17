import { findClient, requestOpen } from './launcher.mjs'

export const name = 'command-yumechat'
export const inject = ['commands']

const pages = [
  ['chat', '聊天'],
  ['live2d', 'Live2D', '舞台'],
  ['teach', '教学'],
  ['storyboard', '分镜'],
  ['characters', '角色'],
  ['models', '模型'],
  ['agent', '智能体'],
  ['scenes', 'HTML 场景', 'html', '场景'],
  ['settings', '设置'],
]
const shortcuts = new Map()
for (const page of pages) {
  for (const word of page) shortcuts.set(word.toLowerCase(), page)
}

const help = [
  '输入 /yume 打开聊天，或在后面加页面名。中文也可以，例如 /yume 分镜。',
  ...pages.map(([id, label]) => `/yume ${id}  ·  ${label}`),
  '/yume check  ·  检查 Windows 客户端位置，不启动应用',
].join('\n')

const success = text => ({ kind: 'success', text })
const failure = text => ({ kind: 'error', text })

export function apply(ctx) {
  // CommandRuntime 将注册项绑定到当前 Cordis 作用域，重载时自动注销。
  ctx.commands.register({
    definitionId: 'dsh-yumechat/yume',
    name: 'yume',
    description: '打开 YumeChat 的聊天、Live2D、教学、分镜或 HTML 场景',
    input: { hint: '[chat | live2d | teach | storyboard | html | help]' },
    recordInput: false,
    async handler({ rawInput, signal }) {
      const input = rawInput.trim().toLowerCase()
      if (input === 'help' || input === '帮助') return success(help)
      const check = input === 'check' || input === '检查'
      const page = shortcuts.get(input || 'chat')
      if (!check && !page) return failure('无法识别页面。输入 /yume help 查看可用名称。')
      if (signal.aborted) return failure('已取消。')
      if (process.platform !== 'win32') return failure('请在安装了 YumeChat 的 Windows 电脑上运行 Harness。')
      const client = await findClient()
      if (!client) return failure('找不到客户端。请将 YUMECHAT_EXE 设为 YumeChat.exe 的完整路径，再重启 Harness。')
      if (check) return success('已找到 YumeChat.exe。使用 /yume 启动聊天。')
      if (signal.aborted) return failure('已取消。')
      try {
        await requestOpen(client, page[0])
        return success(`已请求 YumeChat 打开「${page[1]}」。`)
      } catch {
        return failure('启动失败。请确认能直接运行 YumeChat.exe，并检查 Windows 权限。')
      }
    },
  })
}
