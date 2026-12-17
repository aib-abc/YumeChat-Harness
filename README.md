# YumeChat for DeepSeek Harness

**在同一个桌面窗口里切换 YumeChat 和原生 Agent。** 插件启动后直接显示角色对话和 Live2D 舞台。顶部的 **Agent** 标签会显示 Harness 自己的工作区、会话、任务、插件和设置。点窗口上沿的 **← 返回 YumeChat** 即可继续刚才的对话。

作者 [aib-abc](https://github.com/aib-abc) · [独立桌面版](https://github.com/aib-abc/YumeChat) · [版本记录](https://github.com/aib-abc/YumeChat-Harness/releases) · [反馈问题](https://github.com/aib-abc/YumeChat-Harness/issues)

![在 Harness 窗口中运行的 YumeChat 角色对话与模型舞台](docs/screenshots/workspace.png)

## 安装或升级到 2.0.0

适用于 Windows 上的 DeepSeek Harness Desktop。开发和验证使用桌面端随附的 DSH 0.3.0-rc.3 运行环境。**首次安装 Harness 后请先启动一次，等原生主界面出现并初始化桌面配置，再完全退出。** 需要本机用户配置、可写的应用目录和支持 WebGL 的图形环境。其他预览版本的插件加载接口可能变化。

请先阅读[许可与资源说明](NOTICE.md)和[第三方许可](THIRD-PARTY.md)。构建包中 Cubism Web Framework 部分适用 [Live2D Open Software License](https://www.live2d.com/eula/live2d-open-software-license-agreement_cn.html)。接收该部分须承接其协议，若不接受，请勿下载、安装或传播含该部分的构建包。

1. [下载 Windows 插件压缩包](https://github.com/aib-abc/YumeChat-Harness/releases/download/v2.0.0/YumeChat-Harness-2.0.0-Plugin.zip)，完整解压。可用 [SHA256SUMS.txt](https://github.com/aib-abc/YumeChat-Harness/releases/download/v2.0.0/SHA256SUMS.txt) 核对文件。
2. 双击 **Install.cmd**。安装器自动查找 Harness 桌面版，通过其自带的插件管理器安装到 `desktop` 配置。若找不到便携版，先打开一次 Harness，保持它运行并再双击安装器。
3. 看到安装成功后，保存手头的工作，从 Harness 菜单完全退出并重新打开。启动时应直接看见上图。无需另装 YumeChat、Node.js 或 Live2D Core，也无需在聊天框中输入任何指令。
4. 首次使用模型服务时，点 **Agent** 检查 Harness 的账号与模型配置。回到 YumeChat 的 **设置 → 模型服务** 选择模型。自动模式优先使用可用的 DeepSeek Flash，找不到时选择列表中的首项。已明确选择的服务不可用时会提示重新选择。

**从 1.x 升级**直接按上述步骤安装，无需先卸载。旧版只注册了 `/yume`。如果管理器显示 `Already up to date`，又提示“无法从依赖变更中确定安装了哪一个包”，说明这次安装没有产生可识别的依赖变更。重复提交相同的 Git 地址可能仍会复用锁定版本。双击安装器会准备独立的本地副本并检查实际安装结果。

安装前会备份现有的 `package.json`、`pnpm-lock.yaml` 和 `pnpm-workspace.yaml` 到 `%LOCALAPPDATA%\YumeChat\Harness\backups`。运行副本位于同级的 `packages`，请保留该目录。安装器无需替换 Harness 的可执行文件或修改其应用包。

## 使用

| 入口 | 操作 |
| --- | --- |
| 对话与角色 | 管理会话、编辑角色卡和世界书、邀请角色群聊，接收流式回复。沉浸模式可让模型铺满舞台。 |
| 模型 | 内置 11、ATRI 和 Hiyori。选择 ZIP 或文件夹导入，点击「绑定角色」或「设为默认」。模型描述文件还需要同目录的纹理、动作与模型数据。 |
| 设置 | 切换十套主题，调节磨砂边缘、动效、字号、面板透明度、快捷短语、模型位置和气泡方向。 |
| 教学 | 浏览数学、物理课程和视频，操作滑块，按步骤演示或做练习。点击「AI 出题」生成练习，点击「制作讲解」保存分步说明。 |
| 分镜 | 试读《潮汐来信》，也可以新建项目、填写脚本、定制排版、逐镜编辑、修改生成稿和导出 HTML、Markdown、CSV 或 JSON。角色参考图只保留在工作台，生成使用文字描述。 |
| HTML | 进入《坂道来信》三维场景，或切换到另一个内置场景。建议先点击画面使其获得键盘焦点。 |
| Agent | 回到当前原生 Harness 窗口。可通过顶部按钮或 Ctrl + Alt + Y 往返。原生任务仍由 Harness 管理。 |

![点击 Agent 后的原生 Harness 窗口，顶部可返回工作台](docs/screenshots/agent.png)

### 分镜与教学

![分镜排版与镜头工作台](docs/screenshots/storyboard.png)

![互动教学与模型舞台](docs/screenshots/teaching.png)

## 数据与边界

- 工作台通过 Harness 客户端插件模块挂载，保留原生界面。两边独立管理会话。切到 Agent 会保留当前工作台页面和未发送草稿，暂停模型渲染与正在播放的课程视频。关闭应用前请保存重要内容。
- 工作台会话、项目、偏好和自行导入的模型保存在宿主浏览器的 IndexedDB。更换来源或清除应用数据可能使记录不可用。独立版和原生 Agent 的历史记录不会自动迁移。建议定期导出重要对话和分镜。
- 宿主后端只向本机已认证的所有者提供工作台。对话、AI 出题、生成讲解和分镜会把相应文字及必要上下文交给所选服务，可能产生费用。接口密钥由 Harness 管理，插件不会要求在前端重填密钥。不要在对话里输入密码或令牌。
- 角色对话使用模型服务。涉及读写文件、工具执行和工作区权限的任务请切换到原生 Agent。独立版的摄像头面捕、桌面挂件和本地语音合成不在此插件内。插件未打包个人 Skills、专有 Cubism Core 或任何用户配置。
- 若页面未正常启动，可点启动页的「进入原生 Agent」，在原生插件管理器中核对 `dsh-yumechat` 是否启用及版本。需要恢复原有启动界面时在该处停用或卸载并重启。请勿删除整个配置目录。

## 开发与校验

仓库的 `web/` 已包含浏览器产物和校验过的资源。`client.js` 控制同窗切换，`index.mjs` 提供认证路由、媒体分段读取与模型流，`src/` 负责页面适配和本地存储。`release-files.json` 记录浏览器产物的 SHA-256。

本地运行测试需要 Node.js 22 或更高版本。重新构建还需检出 [YumeChat v2.0.1](https://github.com/aib-abc/YumeChat/tree/v2.0.1) 并安装其锁定依赖。以下 PowerShell 示例在两个仓库的共同父目录运行。

```powershell
git clone --branch v2.0.1 --depth 1 https://github.com/aib-abc/YumeChat.git
git clone https://github.com/aib-abc/YumeChat-Harness.git
npm --prefix ./YumeChat ci
$env:YUMECHAT_SOURCE = (Resolve-Path ./YumeChat).Path
npm --prefix ./YumeChat-Harness run build
npm --prefix ./YumeChat-Harness test
```

测试使用本机模拟模型，覆盖资源完整性、访问权限、视频分段读取、模型路由和分段回复，不会调用付费接口。公共发布应按清单收录浏览器文件，避免加入旧构建、缓存和个人数据。

## 社区与版权

欢迎非营利学习、交流和反馈。**YumeChat 交流群 1138122366**

<img src="docs/community.jpg" alt="YumeChat QQ 交流群二维码" width="240">

原创且有权授权的代码采用 [MIT](LICENSE)。模型、美术、课程、场景、截图、标识及第三方组件各自保留原有权利，详见[许可说明](NOTICE.md)。本项目由社区独立维护。软件按现状提供，生成内容可能有误，请自行复核。若发现权利或署名问题，请在 [Issues](https://github.com/aib-abc/YumeChat-Harness/issues) 提供文件路径与权利依据，避免公开个人证件或密钥。
