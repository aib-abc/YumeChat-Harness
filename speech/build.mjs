// Developer-only build. Runtime imports the static local client. No network or installers.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const modules = resolve(process.argv[2] || join(here, 'node_modules'))
const esbuild = existsSync(join(modules, 'esbuild/package.json'))
  ? createRequire(import.meta.url)(join(modules, 'esbuild'))
  : createRequire(join(process.env.YUMECHAT_SOURCE || here, 'package.json'))('esbuild')
if (esbuild.version !== '0.21.5') throw Error('Use esbuild 0.21.5.')
const packages = [
  ['msedge-tts', '2.1.1', 'dist', 'd923898e41cc005b89e3bf1ed8be132f086b87ecb19144114da56fd1a3e7a11f'],
  ['ws', '8.23.3', 'lib', '75bd2ebb18ceedf8a12eea8524aac8755be5b046aefa0535722fabae3a06c088']
]
const notices = ['# 语音客户端第三方许可', '', '下列声明适用于本目录的 edge-client.cjs。具体改动见 [构建说明](README.md)。', '']
for (const [name, version, lib, digest] of packages) {
  const dir = join(modules, name)
  const checksum = createHash('sha256')
  const js = readdirSync(join(dir, lib)).filter(f => f.endsWith('.js')).sort().map(f => lib + '/' + f)
  for (const file of ['LICENSE', ...js]) checksum.update(file + '\0').update(readFileSync(join(dir, file))).update('\0')
  if (checksum.digest('hex') !== digest || JSON.parse(readFileSync(join(dir, 'package.json'))).version !== version)
    throw Error('Unexpected source files for ' + name + ' ' + version)
  notices.push('## ' + name + ' ' + version + ' · MIT', '', '~~~text', readFileSync(join(dir, 'LICENSE'), 'utf8').trim(), '~~~', '')
}

const entry = join(modules, 'msedge-tts/dist/MsEdgeTTS.js')
const client = join(modules, 'ws/lib/websocket.js')
const result = await esbuild.build({
  absWorkingDir: modules, entryPoints: [entry], platform: 'node', target: 'node22', format: 'cjs',
  bundle: true, write: false, metafile: true, charset: 'utf8', legalComments: 'eof', minify: true,
  define: { 'process.env.WS_NO_BUFFER_UTIL': 'true', 'process.env.WS_NO_UTF_8_VALIDATE': 'true' },
  banner: { js: '// msedge-tts 2.1.1 + ws 8.23.3. See LICENSES.md and README.md in this directory.' },
  plugins: [{ name: 'node-audio-only', setup(build) {
    build.onResolve({ filter: /^isomorphic-ws$/ }, () => ({ path: client }))
    build.onResolve({ filter: /^buffer\/index$/ }, () => ({ path: 'node:buffer', external: true }))
    build.onLoad({ filter: /MsEdgeTTS\.js$/ }, ({ path }) => {
      if (path !== entry) return
      const contents = readFileSync(path, 'utf8')
        .replace(/^const (?:axios_1|fs|utils_1) = .*$/gm, '')
        .replace(/^    (?:async )?(?:toFile|rawToFile|rawToStream|_rawSSMLRequestToFile|getVoices)\(.*?\n    \}/gms, '')
        .replace(/^    _log\(\.\.\.o\) \{.*?\n    \}/ms, '    _log() {}')
      return { contents, loader: 'js' }
    })
  }}]
})
const text = result.outputFiles[0].text
const inputs = Object.keys(result.metafile.inputs)
if (inputs.some(name => !/^(?:msedge-tts\/dist|ws\/lib)\//.test(name)) ||
  /console\.|axios|writeFile|require\(["'](?:bufferutil|utf-8-validate)/.test(text))
  throw Error('Unexpected client modules or features')
writeFileSync(join(here, 'edge-client.cjs'), text)
writeFileSync(join(here, 'LICENSES.md'), notices.join('\n').replace(/\r\n/g, '\n'))
console.log('Built edge-client.cjs', createHash('sha256').update(text).digest('hex'))
