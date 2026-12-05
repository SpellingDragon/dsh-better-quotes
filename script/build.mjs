import { build } from 'esbuild'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'lib')
const clientTmp = resolve(out, '.client.cjs')
const require = createRequire(import.meta.url)

/**
 * PDF.js keeps its Worker, its CMaps, its standard fonts, and its image decoders in files a browser build
 * would normally fetch by URL. The client bundle has no module URL and no server route, so the Worker
 * source is embedded as a string and every resource is inlined as base64.
 */
/** Resource directories PDF.js asks its `BinaryDataFactory` for, by option name. */
const PDFJS_ASSET_DIRECTORIES = [
  ['cMapUrl', 'cmaps'],
  ['standardFontDataUrl', 'standard_fonts'],
  ['wasmUrl', 'wasm'],
]

/** Resolve `pdfjs-dist`'s installed root, so the embedded assets match the bundled runtime version. */
function pdfjsRoot() {
  return dirname(require.resolve('pdfjs-dist/package.json'))
}

/** Every bundled resource as base64, keyed by PDF.js's own request names. */
async function pdfjsAssets() {
  const base = pdfjsRoot()
  const kinds = await Promise.all(PDFJS_ASSET_DIRECTORIES.map(async ([kind, directory]) => {
    const names = (await readdir(join(base, directory))).filter(name => !name.startsWith('LICENSE')).sort()
    const files = await Promise.all(names.map(async name => [
      name,
      (await readFile(join(base, directory, name))).toString('base64'),
    ]))
    return [kind, Object.fromEntries(files)]
  }))
  return JSON.stringify(Object.fromEntries(kinds))
}

/** Embed the Worker as a string: the dynamic client factory cannot resolve a Worker file path. */
const pdfjsWorkerPlugin = {
  name: 'better-quotes-pdf-worker',
  setup(context) {
    context.onResolve({ filter: /^pdfjs-dist\/build\/pdf\.worker\.min\.mjs\?raw$/ }, () => ({
      path: resolve(pdfjsRoot(), 'build/pdf.worker.min.mjs'),
      namespace: 'pdf-worker-source',
    }))
    context.onLoad({ filter: /.*/, namespace: 'pdf-worker-source' }, async (args) => ({
      contents: `export default ${JSON.stringify(await readFile(args.path, 'utf8'))};`,
      loader: 'js',
    }))
  },
}

const assets = await pdfjsAssets()

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

await build({
  entryPoints: [resolve(root, 'src/index.ts')],
  outfile: resolve(out, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  external: ['@deepseek-ai/*', 'node:*'],
  logLevel: 'info',
})

await build({
  entryPoints: [resolve(root, 'src/client/index.ts')],
  outfile: clientTmp,
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', '@deepseek-ai/dsh-client-store', '@deepseek-ai/dsh-client-ui-primitives'],
  define: { __DSH_PDFJS_ASSETS__: assets },
  plugins: [pdfjsWorkerPlugin],
  logLevel: 'info',
})

const body = await readFile(clientTmp, 'utf8')
const wrapped = `window.__ModuleLoader__.load({\n  id: "dsh-better-quotes",\n  factory: (require) => {\n    var module = { exports: {} };\n    var exports = module.exports;\n${body}\n    return module.exports;\n  }\n});\n`
await writeFile(resolve(out, 'client.js'), wrapped)
await rm(clientTmp)
