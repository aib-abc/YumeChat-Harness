# YumeChat 语音服务

主入口为 [speech.mjs](../speech.mjs)。打包后的插件直接使用同目录下的 `edge-client.cjs`，运行时只依赖 Node.js 22 或更新版本。Edge 在线朗读需要网络，本机 GPT-SoVITS 需要用户自行运行 [api_v2.py](https://github.com/RVC-Boss/GPT-SoVITS/blob/main/api_v2.py) 并准备有权使用的参考音频。

## 服务与隐私

- **Edge** 使用 [msedge-tts 2.1.1](https://www.npmjs.com/package/msedge-tts/v/2.1.1) 和 [ws 8.23.3](https://www.npmjs.com/package/ws/v/8.23.3)。两者的 MIT 许可保留在 [LICENSES.md](LICENSES.md)。在线朗读将本次待朗读文本、音色与语速、音调参数发送到微软的朗读服务。使用前请确认适用的 [Microsoft 服务协议](https://www.microsoft.com/servicesagreement)。第三方客户端的代码许可与在线服务的使用条件分别适用。
- **本机 GPT-SoVITS** 使用回环地址上的 HTTP 接口，传递本次文本、参考音频路径、参考文本及合成参数。只接受 `127.0.0.1`、`localhost` 或 `[::1]` 和显式端口 1024–65535。固定调用 `/tts`，不跟随重定向。探测仅发送无正文 GET 请求，识别 v2 接口缺少必要输入时的响应。探测成功表示接口可达，权重与参考音频是否可用需另行试听。
- 后端处理器不记录朗读文本，不向另一种引擎转发失败请求。服务自身可能记录输入或请求信息，使用前请检查所选服务的日志与数据策略。
- Edge 客户端使用与上游版本一起发布的公共协议常量，来源见 [msedge-tts 2.1.1 发行包](https://registry.npmjs.org/msedge-tts/-/msedge-tts-2.1.1.tgz) 的 `dist/MsEdgeTTS.js` 与 `dist/SecMsGec.js`。这些常量不来自用户账号。该实现不读取用户浏览器 Cookie、个人密钥或远程更新脚本。每次尝试建立新会话，握手时的服务器时间校正交由原版客户端处理。网络瞬断在总时限内重试，服务拒绝请求时提示用户。

## 调用约定

宿主先检查已认证的本机所有者身份，再将 `POST /yumechat/speech` 交给处理器。请求头需要 `Content-Type: application/json` 和 `x-yumechat: speech`。每次请求最多 64 KiB，文本最长 3000 个 Unicode 码点。

| 字段 | 含义 |
| --- | --- |
| `text` | 本次朗读的纯文本。 |
| `cfg.engine` | `edge` 或 `gpt-sovits`。 |
| `cfg.edgeVoice` | Edge 音色短名，如 `zh-CN-XiaoxiaoNeural`、`ja-JP-NanamiNeural`、`en-US-AriaNeural`。设为 `auto` 时优先使用 `voice.textLang`，否则根据文本初步判断。 |
| `cfg.edgeRate`、`cfg.edgePitch` | Edge 语速百分比和音调偏移 Hz。 |
| `cfg.baseUrl`、`cfg.mode` | 本机服务地址，如 `http://127.0.0.1:9880`，模式为 `v2`。 |
| `voice` | 本机合成使用 `referWavPath`、`promptText`、`promptLang`、`textLang`、`speed`、`topK`、`topP`、`temperature`。中日英语种代码依次为 `zh`、`ja`、`en`。 |
| `cfg.timeoutMs`、`cfg.timeoutRetry` | 总时限默认 60 秒，重试默认 1 次，最多 2 次。 |
| `probe` | 为 `true` 时仅探测本机服务，返回 `{ok,ms,message}`。 |

成功合成返回 MP3 或 WAV 二进制。失败返回 HTTP 非 2xx 状态和简短中文提示。

## 维护者构建与验证

发布包已经包含客户端，无需执行以下步骤。维护者可在插件根目录使用 PowerShell 重现构建。请单独创建临时项目并显式指定安装路径。不要将临时目录放入发行包。

~~~powershell
$BuildRoot = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $BuildRoot -ErrorAction Stop | Out-Null
[System.IO.File]::WriteAllText((Join-Path $BuildRoot 'package.json'), '{"name":"speech-build","private":true}')
npm.cmd install --prefix "$BuildRoot" --no-audit --no-fund --ignore-scripts --save-exact esbuild@0.21.5 msedge-tts@2.1.1 ws@8.23.3
if ($LASTEXITCODE -ne 0) { throw '语音构建依赖安装失败' }
node speech/build.mjs (Join-Path $BuildRoot 'node_modules')
if ($LASTEXITCODE -ne 0) { throw '语音客户端构建失败' }
node --test test/speech.test.mjs
~~~

[构建脚本](build.mjs) 固定两个运行库的版本和源码校验值。它以 Node 原生 Buffer 替代浏览器兼容层，只打包 ws 客户端，移除音色列表 HTTP 请求、日志和文件输出。产物只导入 Node 内置模块。构建不访问在线服务，更新依赖时请复核新版本、许可和输出摘要。

自动测试默认使用本机模拟服务。设置 `YUMECHAT_TEST_EDGE=1` 后再次执行测试会向微软发送测试文件内三句固定的中、日、英文短句，不读取聊天记录。测试将返回内容保存在内存中。
