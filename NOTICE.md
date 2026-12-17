# YumeChat for DeepSeek Harness · 许可与归属

本项目由 **aib-abc** 维护。插件作者有权授权的原创代码和文档采用 [MIT 许可证](LICENSE)。作者鼓励将项目用于非营利的学习、创作与交流。这项倡议不改变 MIT 许可的权利与条件。

## 代码来源

本插件复用并改编 [YumeChat v2.0.1](https://github.com/aib-abc/YumeChat/tree/v2.0.1) 的 React 界面、十套主题、对话与角色状态、分镜排版及导出、互动课堂、Live2D 舞台和独立的 YumeChat MOC 引擎。原项目有权授权的原创代码遵循其 [MIT 许可证](https://github.com/aib-abc/YumeChat/blob/v2.0.1/LICENSE)，Copyright (c) 2026 aib-abc。本插件调整了界面入口、存储、资源加载与模型服务连接，使工作台可在 Harness 窗口内运行。

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供插件宿主和模型服务，[Cordis](https://github.com/cordiverse/cordis) 提供插件上下文。宿主、运行环境和外部服务适用各自的许可与服务条款。项目由社区独立维护，名称与商标归各自权利人所有，未获相关厂商背书。

## 渲染组件

| 组件 | 用途与归属 |
| --- | --- |
| YumeChat MOC | YumeChat v2.0.1 的独立实现，处理模型 `11` 所用的旧版 MOC 数据。 |
| [Purism Core 1.1.0](https://github.com/SakuraMotion/PurismCore/releases/tag/v1.1.0) | Sakura Motion Project © 2026。随包提供的 Web 版本用于 ATRI 和 Hiyori 等 MOC3 模型，详见[原始 MIT 许可](web/runtime/purism/LICENSE)。 |
| [PixiJS](https://pixijs.com/) 与 [pixi-live2d-display](https://github.com/guansss/pixi-live2d-display/tree/v0.4.0) | 负责模型显示和交互。库本身采用 MIT，所引用的 Cubism Web Framework 部分有独立条款。 |
| [Cubism Web Framework](https://github.com/guansss/CubismWebFramework/blob/master/LICENSE.md) | 框架代码版权归 Live2D Inc. 所有。使用和发布前请核对 [Live2D Open Software License](https://www.live2d.com/eula/live2d-open-software-license-agreement_en.html) 与 [Cubism SDK 发布许可](https://www.live2d.com/en/download/cubism-sdk/release-license/)。本插件未随附 Live2D 专有 Cubism Core。 |

> **接收和转发框架代码前请阅读。** 根据 [Live2D Open Software License 第 2.2.3 条「向第三方发布」](https://www.live2d.com/eula/live2d-open-software-license-agreement_cn.html)，依该条款向第三方发布 Cubism Web Framework 及其修改版本时，接收方须同意承接并遵守该协议。**未接受该协议，请勿使用或传播这些框架代码及包含它们的构建包。** 依此条款继续向其他第三方分发时，请先确认对方同意承接该协议。向发布者或终端用户发布的条件另见该协议第 2.2.1 条及第 2.3 条。

前端还使用 React、Zustand、Three.js、Marked、fflate 等组件。具体版本、作者署名及许可原文见 [第三方软件声明](THIRD-PARTY.md)。请随发布包保留这些声明、[LICENSE](LICENSE) 和各组件自带的许可文件。

## 语音与面捕

语音客户端及其依赖的许可见 [speech/LICENSES.md](speech/LICENSES.md)，网络服务及本机服务的使用说明见 [speech/README.md](speech/README.md)。桌面组件所用的 Microsoft WebView2 SDK 文件随附[许可](desktop/webview2/LICENSE.txt)和[声明](desktop/webview2/NOTICE.txt)。MediaPipe 的说明见[第三方软件声明](THIRD-PARTY.md)。面捕模型在首次使用时由用户设备单独获取，不随代码或安装包分发。

## 模型、课程与其他素材

随包资源来自 YumeChat v2.0.1 的公开资源清单。代码的 MIT 许可不授予下列素材的再分发、商用、改编或训练权利。使用时请核对对应素材的授权范围。

- **模型** · `web/runtime/models/` 中的 11、ATRI、Hiyori 及其角色形象、模型数据、贴图、动作、表情、声音等分别归原权利人所有。Hiyori 相关权利归 Live2D Inc. 等权利人，参见 [Live2D 官方示例素材说明](https://www.live2d.com/en/learn/sample/)。11 与 ATRI 的使用范围以相应权利人授权为准。
- **课堂** · `web/runtime/lessons/` 提供数学、物理讲解视频、图解、交互实验和离线课程压缩包。题目、演示、旁白和视听素材各自保留原有权利。
- **场景与展示资料** · `web/runtime/scenes/` 包含《坂道来信 · 东京四谷》和《太阳雨中的小渔港》。前者内嵌的 Three.js 保留独立 MIT 声明。画面、图标、截图与文档中的角色或其他素材归各自权利人所有。

## 权利问题与联系

如有署名遗漏、许可疑问或侵权投诉，请通过 [YumeChat-Harness Issues](https://github.com/aib-abc/YumeChat-Harness/issues) 提供涉及的版本、文件路径、权利来源或公开链接，以及希望采取的措施。维护者会核实并按需补充署名、更正或移除相关内容。请勿在公开页面提交身份证件、未公开合同、访问密钥或其他敏感资料。
