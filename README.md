# YumeChat Harness

在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 Web 会话里输入 `/yume 分镜`，即可启动 [YumeChat](https://github.com/aib-abc/YumeChat) 并打开分镜页。客户端已经运行时，会将对应窗口带到前台。输入 `/yume` 直接回到聊天。

这是一款独立的 Windows 命令插件。它通过 `dsh.bundle.patch` 加载，使用 `ctx.commands.register` 注册用户命令，无须 API Key 或额外运行时依赖。

## Windows 完整版

[下载 Windows x64 完整版 1.0.1](https://github.com/aib-abc/YumeChat-Harness/releases/download/v1.0.1/YumeChat-Harness-1.0.1-Windows-x64.zip)

完整版包含 YumeChat 2.0.1 和 Harness 插件 1.0.1。完整解压后，双击根目录的 `YumeChat.exe` 即可启动客户端。打开「模型」即可使用 11、ATRI 和 Hiyori，三个模型均可离线显示，无须另装运行库。

要从已有的 Harness 会话切换页面，请按下面的步骤连接。

1. 确认同一台 Windows 电脑上可以运行 `dsh web`。安装脚本需要 Node.js、pnpm 和 Harness CLI，请先在终端检查 `node --version`、`pnpm --version`、`dsh --version`。
2. 将整个压缩包解压到准备长期存放的位置。保留客户端和插件的相对位置。

   ```text
   D:\Apps\YumeChat\
   ├─ YumeChat.exe
   └─ YumeChat-Harness\
      ├─ Install.cmd
      ├─ package.json
      └─ …
   ```

3. 双击 `Install.cmd`。脚本检查客户端和 Harness，将本地包安装到当前用户的 `web` 配置，并核对插件条目。保留这个目录，pnpm 会链接到它。
4. 重启 `dsh web`，在会话输入框中先发送 `/yume check`，再发送 `/yume 分镜`。第一条只检查路径，第二条可验证实际窗口切换。

安装脚本使用当前环境中的 `DSH_HOME`。如果平时在特定终端设置此变量，请在同一终端运行 `node .\install.mjs`。仅在自己控制的本机 Harness 配置上启用。命令启动的是 Harness 所在电脑上的应用。

## 已有客户端时使用轻量版

如果已经有支持 `--yume-open` 的 YumeChat，可单独下载[插件源码](https://github.com/aib-abc/YumeChat-Harness)。将含有 `Install.cmd` 的整个插件目录放在 `YumeChat.exe` 旁边，按上面的步骤安装并验证。源码包不含桌面程序和模型。

## 命令

| 输入 | 打开的页面 |
| --- | --- |
| `/yume`、`/yume chat`、`/yume 聊天` | 聊天 |
| `/yume live2d`、`/yume 舞台` | Live2D 模型管理 |
| `/yume teach`、`/yume 教学` | 教学 |
| `/yume storyboard`、`/yume 分镜` | 分镜 |
| `/yume characters`、`/yume 角色` | 角色 |
| `/yume models`、`/yume 模型` | 模型管理 |
| `/yume agent`、`/yume 智能体` | Agent |
| `/yume html`、`/yume scenes`、`/yume 场景` | HTML 场景 |
| `/yume settings`、`/yume 设置` | 设置 |

`/yume help` 或 `/yume 帮助` 显示命令列表。英文参数忽略大小写。

## 客户端放在其他位置

插件先检查 `YUMECHAT_EXE`。未设置时依次检查插件目录、上一级目录、`%LOCALAPPDATA%\Programs\YumeChat` 和 `%ProgramFiles%\YumeChat`。若显式路径错误，会停止查找。请指向本地的 `YumeChat.exe`，不要指向快捷方式或安装程序。

在插件目录打开 PowerShell，可为本次终端指定路径并启动。

```powershell
$env:YUMECHAT_EXE = 'D:\Apps\YumeChat\YumeChat.exe'
node .\install.mjs
dsh web
```

若需持久生效，请在 Windows 用户环境变量中保存 `YUMECHAT_EXE`，然后重新打开终端。

## 手动安装与卸载

在插件目录打开 PowerShell。以下命令适用于 Harness 的交互式 `web` 配置。首次使用可先运行 `dsh web` 完成初始化，退出后再安装。

```powershell
dsh plugin --profile web add "$((Get-Location).Path)"
dsh web
```

如果命令没有出现在输入框的斜杠菜单，请在插件管理页检查 `dsh-yumechat` 与 `command-yumechat` 是否启用，然后重启 Harness。升级时可在原目录替换插件文件并重新运行安装脚本。需要移动目录或卸载时，先执行以下命令。

```powershell
dsh plugin --profile web remove dsh-yumechat
```

卸载只移除该配置中的插件。客户端和聊天数据保持原样。

## 隐私与边界

- 只传一个固定的页面参数，例如 `--yume-open=storyboard`。不接收附件、提示词、草稿、文件路径、URL 或任意命令。插件不会替用户发消息、生成分镜或执行 HTML。
- 通过 Node.js 直接启动客户端，禁用 shell，仅传递桌面应用需要的系统环境变量。插件不读取用户密钥、聊天记录或客户端配置，也不发起网络请求。
- Harness 会记录命令的开始和结果。插件设置 `recordInput: false`，并避免在返回信息中回显参数、系统错误和本机路径。请不要向命令输入任何敏感信息。
- “已请求”表示 Windows 已创建进程。若窗口没有切换，请检查客户端版本以及 `YUMECHAT_EXE` 指向的副本。只在有交互式命令服务的会话中使用此插件。

## 开发与验证

可在 Node.js 24 下直接运行 `npm test`。完整测试另需已安装的 Harness CLI 和 pnpm。在 Windows 上将下方参数替换为本地 CLI 包的 `lib\bin.js` 路径。

```powershell
node test\harness.mjs 'D:\Tools\node_modules\@deepseek-ai\dsh\lib\bin.js'
npm pack --dry-run
```

已在 Harness `0.2.0-rc.2`、`0.2.1-rc.1`、`0.3.0-rc.3` 的 CLI 和命令服务上验证。集成测试在临时用户目录中运行真实的安装和卸载操作，通过 Cordis 和 CommandRuntime 验证九个目标、中文别名、参数记录与重载。测试替换了最终的进程调用，避免打开个人客户端。npm 包只提供插件运行文件与说明，双击安装脚本随 GitHub 源码和完整版提供。

## 实机效果

以下截图展示了命令打开的 YumeChat 桌面窗口和示例会话。模型 11 使用独立开发的 YumeChat MOC 引擎。ATRI 和 Hiyori 使用内置的 [Purism Core 1.1.0](https://sakura2d.org/)，该引擎采用 MIT 许可证。模型绑定与许可说明见[主应用说明](https://github.com/aib-abc/YumeChat#live2d-安装与许可)和[第三方归属](NOTICE.md)。

![对话与 Live2D](docs/screenshots/chat-greenhouse.png)

| 分镜板 | 互动课堂 |
| --- | --- |
| ![分镜](docs/screenshots/story-cyber.png) | ![教学](docs/screenshots/lesson-aqua.png) |

## 交流

欢迎加入 YumeChat QQ 交流群 **1138122366**，交流使用技巧或反馈问题。

<img src="docs/community.jpg" width="280" alt="YumeChat QQ 交流群 1138122366 二维码">

## 许可与反馈

原创部分由 aib-abc 按 [MIT](LICENSE) 发布。欢迎非营利学习与交流。第三方归属和侵权反馈方式见 [NOTICE.md](NOTICE.md)，使用问题可提交至[项目问题页](https://github.com/aib-abc/YumeChat-Harness/issues)。请勿上传密钥、原始配置或完整会话日志。
