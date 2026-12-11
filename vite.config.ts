import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'

import siteConfiguration from './.figma/make/site.json'
import type { VideoCompressResult, VideoConvertFormat } from './src/utils/videoCompress'


// Vite config — https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // .figma/make/deploy-preview passes `--mode development` for cached-preview builds.
  const emitSourcemaps = mode === 'development'

  return {
    base: process.env.FIGMA_PUBLIC_URL ? `${process.env.FIGMA_PUBLIC_URL}/` : '/',
    build: {
      sourcemap: emitSourcemaps ? 'inline' : false,
      minify: !emitSourcemaps,
    },
    plugins: [
react(),
      tailwindcss(),
      figmaSiteConfiguration(siteConfiguration),
      figmaErrorOverlayReplay(),
      figmaReactRefreshBoundaryFallback(),
      figmaMakeKitPlugin({ storiesGlob: '/src/**/*.stories.{ts,tsx,js,jsx}' }),
      figmaLinkedPackageSourcemaps(),
      tinypngDevProxy(),
      localVideoDevProxy(),
      beijingTimeDevProxy(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host: process.env.FIGMA_DEV_SERVER_HOST || '0.0.0.0',
      port: parseInt(process.env.PORT || '8443'),
      strictPort: true,
      watch: {
        ignored: [
          '**/.figma/**',
          '**/prism-target/**',
          '**/src-tauri/**',
        ],
      },
    },
    preview: {
      host: process.env.FIGMA_DEV_SERVER_HOST || '0.0.0.0',
      port: parseInt(process.env.PORT || '8443'),
    },
  }
})

type FigmaSiteConfiguration = {
  title?: string
  description?: string
  language?: string
  robots?: {
    index?: boolean
  }
  icons?: {
    icon?: string
  }
  openGraph?: {
    image?: string
  }
  analytics?: {
    googleAnalyticsId?: string
  }
  customScripts?: {
    headStart?: string
    headEnd?: string
    bodyStart?: string
    bodyEnd?: string
  }
  accessibility?: {
    addBypassLinks?: boolean
  }
}

/** Applies /.figma/make/site.json to the generated document shell. */
function figmaSiteConfiguration(config: FigmaSiteConfiguration): Plugin {
  function sanitizeHtmlValue(value: string | undefined): string {
    return value?.replace(/[^a-zA-Z0-9_-]/g, '') || ''
  }
  function escapeHtmlText(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }
  function replaceHtmlCommentSlot(html: string, slotName: string, content: string): string {
    return html.replace(`<!-- ${slotName} -->`, content)
  }

  const title = config.title ?? "Figma Make App"
  const description = config.description ?? ''
  // Imported HTML keeps its own favicon. New Makes use PNG because Google Search does not
  // support SVG favicons, even though browsers do.
  const favicon = config.icons?.icon ?? '/favicon.png'
  const socialImage = config.openGraph?.image ?? ''
  const language = sanitizeHtmlValue(config.language) || 'en'
  const googleAnalyticsId = sanitizeHtmlValue(config.analytics?.googleAnalyticsId)
  const headStart = config.customScripts?.headStart ?? ''
  const headEnd = config.customScripts?.headEnd ?? ''
  const bodyStart = config.customScripts?.bodyStart ?? ''
  const bodyEnd = config.customScripts?.bodyEnd ?? ''
  const robotsTxt = config.robots?.index === false ? 'User-agent: *\nDisallow: /\n' : ''

  return {
    name: 'figma-site-configuration',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!robotsTxt || req.url?.split('?')[0] !== '/robots.txt') return next()

        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end(robotsTxt)
      })
    },
    generateBundle() {
      if (!robotsTxt) return

      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: robotsTxt,
      })
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        let result = html
        result = replaceHtmlCommentSlot(result, 'figma:lang', language)
        result = replaceHtmlCommentSlot(result, 'figma:title', escapeHtmlText(title))
        result = replaceHtmlCommentSlot(result, 'figma:head-start', headStart)
        result = replaceHtmlCommentSlot(result, 'figma:head-end', headEnd)
        result = replaceHtmlCommentSlot(result, 'figma:body-start', bodyStart)
        result = replaceHtmlCommentSlot(result, 'figma:body-end', bodyEnd)

        const tags: HtmlTagDescriptor[] = []
        if (description) {
          tags.push({ tag: 'meta', attrs: { name: 'description', content: description }, injectTo: 'head' })
        }
        if (config.robots?.index === false) {
          tags.push({ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' })
        }
        if (favicon) {
          tags.push({ tag: 'link', attrs: { rel: 'icon', href: favicon }, injectTo: 'head' })
        }
        if (title) {
          tags.push({ tag: 'meta', attrs: { property: 'og:title', content: title }, injectTo: 'head' })
        }
        if (description) {
          tags.push({ tag: 'meta', attrs: { property: 'og:description', content: description }, injectTo: 'head' })
        }
        if (socialImage) {
          tags.push(
            { tag: 'meta', attrs: { property: 'og:image', content: socialImage }, injectTo: 'head' },
            { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' }, injectTo: 'head' },
            { tag: 'meta', attrs: { name: 'twitter:image', content: socialImage }, injectTo: 'head' },
          )
        }

        if (googleAnalyticsId) {
          tags.push(
            {
              tag: 'script',
              attrs: {
                async: true,
                src: `https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`,
              },
              injectTo: 'head',
            },
            {
              tag: 'script',
              children: `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', ${JSON.stringify(googleAnalyticsId)});
`,
              injectTo: 'head',
            },
          )
        }

        if (config.accessibility?.addBypassLinks) {
          tags.push(
            {
              tag: 'style',
              children: `
  .figma-bypass-link {
    position: fixed;
    top: 8px;
    left: 8px;
    z-index: 2147483647;
    transform: translateY(-150%);
    border-radius: 6px;
    background: #111827;
    color: #fff;
    padding: 8px 12px;
    font: 600 14px/1.2 system-ui, sans-serif;
    text-decoration: none;
  }
  .figma-bypass-link:focus {
    transform: translateY(0);
  }
`,
              injectTo: 'head',
            },
            {
              tag: 'a',
              attrs: { class: 'figma-bypass-link', href: '#root' },
              children: 'Skip to content',
              injectTo: 'body-prepend',
            },
          )
        }

        return {
          html: result,
          tags,
        }
      },
    },
  }
}

/**
 * Replay the most recent build error to clients that connect after
 * it was first broadcast. Vite buffers an error payload only while
 * no clients are connected and clears the buffer on the first
 * reconnect (see `bufferedMessage` in `createWebSocketServer`), so
 * if the preview iframe reloads after Vite already delivered an
 * error to a live socket, the new socket misses the payload and
 * the overlay stays hidden even though the build is still broken.
 * We intercept `ws.send` to remember the latest error and replay
 * it on every new connection; the cache clears on a successful
 * `update` or `full-reload` so a stale overlay can't survive a
 * fixed build.
 */
function figmaErrorOverlayReplay(): Plugin {
  return {
    name: 'figma-error-overlay-replay',
    apply: 'serve',
    configureServer(server) {
      let lastError: object | null = null

      const origSend = server.ws.send.bind(server.ws) as (...args: any[]) => void
      server.ws.send = ((...args: any[]) => {
        const payload = args[0]
        if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
          const type = (payload as { type?: string }).type
          if (type === 'error') {
            lastError = payload as object
          } else if (type === 'update' || type === 'full-reload') {
            lastError = null
          }
        }
        return origSend(...args)
      }) as typeof server.ws.send

      server.ws.on('connection', (socket) => {
        if (lastError !== null) {
          socket.send(JSON.stringify(lastError))
        }
      })
    },
  }
}

/**
 * Reload when a module that previously defined a React Refresh boundary stops
 * defining one. This happens when an agent moves a component into a new file
 * and replaces the old module with a re-export:
 *
 *   export { default } from './app/App'
 *
 * Vite otherwise accepts the update using the previous module's HMR boundary,
 * but the re-export-only transform no longer registers a replacement for the
 * mounted component family. React reports a successful refresh while leaving
 * the old tree mounted until the page is reloaded.
 */
function figmaReactRefreshBoundaryFallback(): Plugin {
  type ModuleNode = import('vite').ModuleNode
  const hadRefreshBoundary = new Map<string, boolean>()
  const lostRefreshBoundaries = new Set<string>()
  let sendFullReload: (() => void) | null = null

  return {
    name: 'figma-react-refresh-boundary-fallback',
    apply: 'serve',
    enforce: 'post',
    configureServer(server) {
      sendFullReload = () => server.ws.send({ type: 'full-reload', path: '*' })
    },
    handleHotUpdate({ modules, server, timestamp }) {
      if (lostRefreshBoundaries.size === 0) return

      const visited = new Set<ModuleNode>()
      const pending = [...modules]
      while (pending.length > 0) {
        const current = pending.pop()
        if (!current || visited.has(current)) continue
        visited.add(current)

        const moduleId = current.id?.split('?')[0]
        if (moduleId && lostRefreshBoundaries.has(moduleId)) {
          const invalidated = new Set<ModuleNode>()
          for (const updatedModule of modules) {
            server.moduleGraph.invalidateModule(updatedModule, invalidated, timestamp, true)
          }
          sendFullReload?.()
          return []
        }

        pending.push(...current.importers)
      }
    },
    transform(code, id) {
      if (!/\.[jt]sx?(?:\?|$)/.test(id) || id.includes('/node_modules/')) return null

      const moduleId = id.split('?')[0] ?? id
      const hasRefreshBoundary = code.includes('registerExportsForReactRefresh')
      const previousHadRefreshBoundary = hadRefreshBoundary.get(moduleId)
      hadRefreshBoundary.set(moduleId, hasRefreshBoundary)

      if (hasRefreshBoundary) lostRefreshBoundaries.delete(moduleId)
      if (previousHadRefreshBoundary && !hasRefreshBoundary) {
        lostRefreshBoundaries.add(moduleId)
        queueMicrotask(() => sendFullReload?.())
      }

      return null
    },
  }
}

/**
 * Serves a blank render-target page at /.figma/make/kit.html that
 * the Figma preview script drives directly. The page exposes a
 * registry of every file matching `storiesGlob` on
 * window.__FIGMA__.stories so the design surface can dynamically
 * import + mount each entry into its own grid view.
 *
 * Dev-only: `apply: 'serve'` gates the plugin to `vite dev`. Prod
 * builds (`vite build`) skip it entirely so the route doesn't leak
 * into shipped bundles.
 */
function figmaMakeKitPlugin(options: { storiesGlob: string | string[] }): Plugin {
  const storiesGlob = Array.isArray(options.storiesGlob) ? options.storiesGlob : [options.storiesGlob]
  const ROUTE = '/.figma/make/kit.html'
  const VIRTUAL_ID = 'virtual:figma-stories'
  const RESOLVED_ID = '\0' + VIRTUAL_ID
  const STORIES_MODULE = `export const stories = import.meta.glob(${JSON.stringify(storiesGlob)})`
  const HTML_BOOTSTRAP = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body>
<div id="figma-make-kit-root"></div>
<script type="module">
  import { stories } from 'virtual:figma-stories'
  window.__FIGMA__ = Object.assign(window.__FIGMA__ ?? {}, { stories })
  window.dispatchEvent(new CustomEvent('figma.ready'))
</script>
</body>
</html>`

  return {
    name: 'figma-make-kit',
    apply: 'serve',
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID
      return null
    },
    load(id) {
      if (id !== RESOLVED_ID) return null
      return STORIES_MODULE
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''
        if (url.split('?')[0] !== ROUTE) return next()

        try {
          res.setHeader('Content-Type', 'text/html')
          res.end(await server.transformIndexHtml(url, HTML_BOOTSTRAP))
        } catch (err) {
          next(err as Error)
        }
      })
    },
  }
}

/**
 * Reports the sources of dependencies linked from outside node_modules (pnpm
 * or npm workspaces, `file:`, `link:`) under `node_modules/<name>/`, the way
 * installed packages appear in sourcemaps. Vite otherwise reports their real
 * path, such as `libraries/<name>/`.
 */
function figmaLinkedPackageSourcemaps(): Plugin {
  const packageJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8'))
  const linkedPackages = Object.keys({ ...packageJson.dependencies, ...packageJson.devDependencies }).flatMap((name) => {
    const installedDir = path.resolve(__dirname, 'node_modules', name)
    try {
      const realDir = fs.realpathSync(installedDir)
      return realDir.split(path.sep).includes('node_modules') ? [] : [{ installedDir, realDir }]
    } catch {
      return []
    }
  })
  const sourceMappingUrl = /\/\/# sourceMappingURL=(\S+)\s*$/

  function installedPath(file: string) {
    const linked = linkedPackages.find(({ realDir }) => file.startsWith(realDir + path.sep))
    return linked && path.join(linked.installedDir, path.relative(linked.realDir, file))
  }
  function readSourceMap(file: string, code: string) {
    const url = sourceMappingUrl.exec(code)?.[1]
    try {
      if (url?.startsWith('data:')) {
        return { map: JSON.parse(Buffer.from(url.split(',')[1], 'base64').toString()), mapDir: path.dirname(file) }
      }
      if (url) {
        const mapFile = path.resolve(path.dirname(file), url)
        return { map: JSON.parse(fs.readFileSync(mapFile, 'utf8')), mapDir: path.dirname(mapFile) }
      }
    } catch {}
    // Without a usable input map, map every line to itself.
    const mappings = code.split('\n').map((_, i) => (i ? 'AACA' : 'AAAA'))
    const map = { version: 3, sources: [file], sourcesContent: [code], names: [], mappings: mappings.join(';') }
    return { map, mapDir: path.dirname(file) }
  }

  return {
    name: 'figma-linked-package-sourcemaps',
    enforce: 'pre',
    load(id) {
      // Leave queried imports such as ?raw and ?url to Vite's own loaders.
      if (id.includes('?') || !/\.[cm]?[jt]sx?$/.test(id) || !installedPath(id)) return null

      const code = fs.readFileSync(id, 'utf8')
      const { map, mapDir } = readSourceMap(id, code)
      const sourceRoot = path.resolve(mapDir, map.sourceRoot ?? '')
      map.sources = map.sources.map((source: string) => {
        const original = path.resolve(sourceRoot, source)
        return installedPath(original) ?? original
      })
      delete map.sourceRoot
      return { code: code.replace(sourceMappingUrl, ''), map }
    },
  }
}

/**
 * Dev-only middleware proxy for TinyPNG API to avoid browser CORS restrictions
 * during Vite preview. In Tauri desktop builds, requests go through the Rust backend.
 */
function tinypngDevProxy(): Plugin {
  const MAX_BODY_BYTES = 25 * 1024 * 1024

  async function readRequestBody(req: import('node:http').IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = []
    let totalBytes = 0
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      totalBytes += buf.length
      if (totalBytes > MAX_BODY_BYTES) {
        throw new Error('Image payload exceeds 25MB limit')
      }
      chunks.push(buf)
    }
    return Buffer.concat(chunks)
  }

  function buildAuthHeader(req: import('node:http').IncomingMessage): string | null {
    const rawKey = req.headers['x-tinypng-key']
    const apiKey = Array.isArray(rawKey) ? rawKey[0] : rawKey
    if (apiKey && apiKey.trim()) {
      return `Basic ${Buffer.from(`api:${apiKey.trim()}`).toString('base64')}`
    }
    const auth = req.headers.authorization
    return typeof auth === 'string' && auth.trim() ? auth : null
  }

  return {
    name: 'tinypng-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url || ''
        const pathname = reqUrl.split('?')[0]

        if (pathname === '/__api/tinypng/shrink' && req.method === 'POST') {
          try {
            const auth = buildAuthHeader(req)
            if (!auth) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'MissingKey', message: 'Missing TinyPNG API key' }))
              return
            }

            const body = await readRequestBody(req)
            const contentType =
              typeof req.headers['content-type'] === 'string'
                ? req.headers['content-type']
                : 'application/octet-stream'

            const upstream = await fetch('https://api.tinify.com/shrink', {
              method: 'POST',
              headers: {
                Authorization: auth,
                'Content-Type': contentType,
              },
              body: new Uint8Array(body),
            })

            const count = upstream.headers.get('compression-count')
            if (count) {
              res.setHeader('Compression-Count', count)
            }
            res.statusCode = upstream.status
            res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json')
            const text = await upstream.text()
            res.end(text)
          } catch (err) {
            res.statusCode = 502
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                error: 'ProxyError',
                message: err instanceof Error ? err.message : 'Upstream proxy failed',
              })
            )
          }
          return
        }

        if (pathname === '/__api/tinypng/output' && (req.method === 'GET' || req.method === 'POST')) {
          try {
            const auth = buildAuthHeader(req)
            if (!auth) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'MissingKey', message: 'Missing TinyPNG API key' }))
              return
            }

            const parsedUrl = new URL(reqUrl, 'http://localhost')
            const targetUrl = parsedUrl.searchParams.get('url') || ''
            if (!targetUrl.startsWith('https://api.tinify.com/')) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'InvalidUrl', message: 'Invalid TinyPNG output URL' }))
              return
            }

            const headers: Record<string, string> = { Authorization: auth }
            let body: string | undefined
            if (req.method === 'POST') {
              const rawBody = await readRequestBody(req)
              headers['Content-Type'] = 'application/json'
              body = rawBody.toString('utf8')
            }

            const upstream = await fetch(targetUrl, {
              method: req.method,
              headers,
              body,
            })

            const count = upstream.headers.get('compression-count')
            if (count) {
              res.setHeader('Compression-Count', count)
            }
            res.statusCode = upstream.status
            res.setHeader(
              'Content-Type',
              upstream.headers.get('content-type') || 'application/octet-stream'
            )
            const arrayBuf = await upstream.arrayBuffer()
            res.end(Buffer.from(arrayBuf))
          } catch (err) {
            res.statusCode = 502
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                error: 'ProxyError',
                message: err instanceof Error ? err.message : 'Upstream output request failed',
              })
            )
          }
          return
        }

        if (pathname === '/__api/tinypng/verify' && req.method === 'POST') {
          try {
            const auth = buildAuthHeader(req)
            if (!auth) {
              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ valid: false, compressionCount: null, message: '请输入 API Key' }))
              return
            }

            const upstream = await fetch('https://api.tinify.com/shrink', {
              method: 'POST',
              headers: { Authorization: auth },
              body: Buffer.alloc(0),
            })

            const countHeader = upstream.headers.get('compression-count')
            const compressionCount =
              countHeader && /^\d+$/.test(countHeader.trim()) ? Number(countHeader.trim()) : null

            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            if (upstream.status === 401) {
              res.end(
                JSON.stringify({
                  valid: false,
                  compressionCount: null,
                  message: 'API Key 无效或已失效',
                })
              )
              return
            }
            if (upstream.status === 429) {
              res.end(
                JSON.stringify({
                  valid: true,
                  compressionCount,
                  message: 'API Key 有效，但本月免费额度已用完',
                })
              )
              return
            }
            res.end(JSON.stringify({ valid: true, compressionCount, message: null }))
          } catch (err) {
            res.statusCode = 502
            res.setHeader('Content-Type', 'application/json')
            res.end(
              JSON.stringify({
                error: 'ProxyError',
                message: err instanceof Error ? err.message : '连接 TinyPNG 服务失败',
              })
            )
          }
          return
        }

        next()
      })
    },
  }
}

/**
 * Dev-only middleware for local FFmpeg video compression during Vite browser preview.
 * In Tauri desktop builds, compression executes directly via Rust commands in src-tauri/src/video.rs.
 */
function localVideoDevProxy(): Plugin {
  const tempRoot = path.join(os.tmpdir(), 'prism-tools-video-dev')
  const uploads = new Map<string, string>()
  const outputs = new Map<string, string>()
  const jobs = new Map<
    string,
    {
      status: 'running' | 'done' | 'error'
      progress: number
      speed: string | null
      child?: ChildProcess
      result?: VideoCompressResult
      error?: string
    }
  >()
  let seq = 1

  function findBinary(binName: 'ffmpeg' | 'ffprobe', customPath?: string): { bin: string; versionLine: string } | null {
    const candidates: string[] = []
    if (customPath && customPath.trim()) {
      const trimmed = customPath.trim()
      if (binName === 'ffmpeg') {
        candidates.push(trimmed)
      } else {
        candidates.push(path.join(path.dirname(trimmed), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'))
      }
    }
    if (process.platform === 'win32') {
      candidates.push(`${binName}.exe`, `C:\\ffmpeg\\bin\\${binName}.exe`)
    } else {
      candidates.push(binName, `/opt/homebrew/bin/${binName}`, `/usr/local/bin/${binName}`, `/usr/bin/${binName}`)
    }

    for (const candidate of candidates) {
      try {
        if (path.isAbsolute(candidate) && !fs.existsSync(candidate)) continue
        const out = execFileSync(candidate, ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
        const firstLine = out.split(/\r?\n/)[0]?.trim() || ''
        return { bin: candidate, versionLine: firstLine }
      } catch {
        // Try next candidate
      }
    }
    return null
  }

  function isAlphaPixelFormat(format: string) {
    return /^(argb|abgr|ayuv|vuya|uyva|ya8|pal8)$/.test(format) ||
      /^(yuva|gbrap|rgba|bgra|ayuv64|ya16|yaf)/.test(format)
  }

  function videoAlpha(codec: string | undefined, pixelFormatHasAlpha: boolean, alphaMode: boolean) {
    // The native VP8/VP9 decoders can ignore WebM's separate alpha plane.
    let decoder: string | undefined
    if (alphaMode && codec === 'vp8') decoder = 'libvpx'
    if (alphaMode && codec === 'vp9') decoder = 'libvpx-vp9'
    return { present: pixelFormatHasAlpha || Boolean(decoder), decoder }
  }

  function probeAlphaWithFfmpeg(ffmpegBin: string, filePath: string) {
    const { stderr } = spawnSync(ffmpegBin, ['-hide_banner', '-nostdin', '-i', filePath], { encoding: 'utf8' })
    const lines = (stderr ?? '').split(/\r?\n/).map((line) => line.trim())
    const index = lines.findIndex((line) =>
      line.startsWith('Stream #') && line.includes(': Video: ') && !line.includes('(attached pic)')
    )
    if (index < 0) return { present: false, decoder: undefined }

    const [codec, ...tokens] = lines[index].split(': Video: ')[1].split(/[^a-z0-9]+/i)
    const nextStream = lines.findIndex((line, offset) => offset > index && line.startsWith('Stream #'))
    const alphaMode = lines.slice(index + 1, nextStream < 0 ? undefined : nextStream)
      .some((line) => /^alpha_mode\s*:\s*1$/i.test(line))
    return videoAlpha(codec, tokens.some(isAlphaPixelFormat), alphaMode)
  }

  function probeVideo(ffprobeBin: string | null, filePath: string) {
    const empty = {
      durationSec: 0,
      width: 0,
      height: 0,
      codec: null,
      audioCodec: null,
      hasAudio: false,
      alpha: undefined,
    }
    if (!ffprobeBin) return empty
    try {
      const raw = execFileSync(
        ffprobeBin,
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
      )
      const parsed = JSON.parse(raw) as {
        format?: { duration?: string }
        streams?: Array<{
          codec_type?: string
          codec_name?: string
          pix_fmt?: string
          tags?: Record<string, string>
          disposition?: { attached_pic?: number }
          width?: number
          height?: number
          duration?: string
        }>
      }
      let durationSec = Number(parsed.format?.duration || 0)
      if (!Number.isFinite(durationSec) || durationSec < 0) durationSec = 0
      const videoStream = parsed.streams?.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1)
      const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio')
      const pixelFormat = videoStream?.pix_fmt
      const alphaMode = Object.entries(videoStream?.tags ?? {})
        .some(([key, value]) => key.toLowerCase() === 'alpha_mode' && value === '1')
      if (durationSec <= 0 && videoStream?.duration) {
        const sd = Number(videoStream.duration)
        if (Number.isFinite(sd) && sd > 0) durationSec = sd
      }
      return {
        durationSec,
        width: videoStream?.width || 0,
        height: videoStream?.height || 0,
        codec: videoStream?.codec_name || null,
        audioCodec: audioStream?.codec_name || null,
        hasAudio: Boolean(audioStream),
        alpha: pixelFormat || alphaMode
          ? videoAlpha(videoStream?.codec_name, isAlphaPixelFormat(pixelFormat ?? ''), alphaMode)
          : undefined,
      }
    } catch {
      return empty
    }
  }

  function spawnFfmpegJob(params: {
    jobId: string
    ffmpegBin: string
    ffprobeBin: string | null
    args: string[]
    outputId: string
    outputPath: string
    outputFormat: VideoConvertFormat
    inputProbe: ReturnType<typeof probeVideo>
    usedRemux: boolean
  }) {
    const child = spawn(
      params.ffmpegBin,
      [...params.args, '-progress', 'pipe:1', '-nostats', params.outputPath],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    )

    const jobState = {
      status: 'running' as 'running' | 'done' | 'error',
      progress: 0,
      speed: null as string | null,
      child,
      result: undefined as VideoCompressResult | undefined,
      error: undefined as string | undefined,
    }
    jobs.set(params.jobId, jobState)

    let stderrBuf = ''
    child.stderr.on('data', (chunk: Buffer) => {
      stderrBuf = (stderrBuf + chunk.toString('utf8')).slice(-4000)
    })

    let stdoutLineBuf = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdoutLineBuf += chunk.toString('utf8')
      const lines = stdoutLineBuf.split(/\r?\n/)
      stdoutLineBuf = lines.pop() || ''
      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (line.startsWith('speed=')) {
          const s = line.slice(6).trim()
          if (s && s !== 'N/A') jobState.speed = s
        } else if (line.startsWith('out_time_us=')) {
          const us = Number(line.slice(12).trim())
          if (Number.isFinite(us) && us >= 0 && params.inputProbe.durationSec > 0) {
            const sec = us / 1_000_000
            jobState.progress = Math.min(
              99,
              Math.max(0, (sec / params.inputProbe.durationSec) * 100)
            )
          }
        } else if (line === 'progress=end') {
          jobState.progress = 100
        }
      }
    })

    child.on('close', (code) => {
      if (jobs.get(params.jobId) !== jobState) return
      if (code === 0 && fs.existsSync(params.outputPath)) {
        outputs.set(params.outputId, params.outputPath)
        const outProbe = probeVideo(params.ffprobeBin, params.outputPath)
        const outputSize = fs.statSync(params.outputPath).size
        jobState.status = 'done'
        jobState.progress = 100
        jobState.result = {
          outputId: params.outputId,
          outputFormat: params.outputFormat,
          outputSize,
          width: outProbe.width || params.inputProbe.width,
          height: outProbe.height || params.inputProbe.height,
          durationSec: outProbe.durationSec || params.inputProbe.durationSec,
          inputWidth: params.inputProbe.width,
          inputHeight: params.inputProbe.height,
          inputCodec: params.inputProbe.codec,
          usedRemux: params.usedRemux,
        }
      } else {
        try {
          if (fs.existsSync(params.outputPath)) fs.unlinkSync(params.outputPath)
        } catch {}
        const tail = stderrBuf.trim().split(/\r?\n/).slice(-3).join(' | ')
        jobState.status = 'error'
        jobState.error = tail ? `FFmpeg 处理失败: ${tail}` : `FFmpeg 处理失败（退出码 ${code}）`
      }
    })
  }

  async function readJsonBody<T>(req: import('node:http').IncomingMessage): Promise<T> {
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T
  }

  return {
    name: 'local-video-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url || ''
        const parsed = new URL(reqUrl, 'http://localhost')
        const pathname = parsed.pathname

        if (!pathname.startsWith('/__api/video/')) {
          return next()
        }

        if (pathname === '/__api/video/check' && req.method === 'GET') {
          const customPath = parsed.searchParams.get('customPath') || undefined
          const found = findBinary('ffmpeg', customPath)
          const probeFound = findBinary('ffprobe', customPath)
          res.setHeader('Content-Type', 'application/json')
          if (!found) {
            res.end(
              JSON.stringify({
                available: false,
                ffmpegPath: null,
                ffprobePath: null,
                version: null,
                error: '未在系统路径中找到可用的 FFmpeg 可执行文件',
              })
            )
            return
          }
          const versionMatch = found.versionLine.match(/^ffmpeg version (\S+)/)
          res.end(
            JSON.stringify({
              available: true,
              ffmpegPath: found.bin,
              ffprobePath: probeFound?.bin || null,
              version: versionMatch?.[1] || found.versionLine,
              error: null,
            })
          )
          return
        }

        if (pathname === '/__api/video/install' && req.method === 'POST') {
          res.setHeader('Content-Type', 'application/json')
          const alreadyFound = findBinary('ffmpeg')
          if (alreadyFound) {
            const probeFound = findBinary('ffprobe')
            const versionMatch = alreadyFound.versionLine.match(/^ffmpeg version (\S+)/)
            res.end(
              JSON.stringify({
                available: true,
                ffmpegPath: alreadyFound.bin,
                ffprobePath: probeFound?.bin || null,
                version: versionMatch?.[1] || alreadyFound.versionLine,
                error: null,
              })
            )
            return
          }

          const runInstall = (): Promise<string | null> =>
            new Promise((resolve) => {
              const isMac = process.platform === 'darwin'
              const isWin = process.platform === 'win32'
              if (!isMac && !isWin) {
                resolve('当前系统不支持自动安装 FFmpeg，请手动安装或指定路径')
                return
              }

              const cmd = isMac
                ? ['/opt/homebrew/bin/brew', '/usr/local/bin/brew', 'brew'].find((p) => {
                    if (p.startsWith('/') && !fs.existsSync(p)) return false
                    try {
                      execFileSync(p, ['--version'], { stdio: 'ignore' })
                      return true
                    } catch {
                      return false
                    }
                  })
                : 'winget.exe'

              if (!cmd) {
                resolve('未检测到 Homebrew，无法自动安装 FFmpeg')
                return
              }

              const args = isMac
                ? ['install', 'ffmpeg']
                : [
                    'install',
                    '--id',
                    'Gyan.FFmpeg',
                    '-e',
                    '--accept-package-agreements',
                    '--accept-source-agreements',
                    '--silent',
                  ]

              const child = spawn(cmd, args, {
                stdio: ['ignore', 'ignore', 'pipe'],
                windowsHide: true,
                env: isMac
                  ? {
                      ...process.env,
                      HOMEBREW_NO_AUTO_UPDATE: '1',
                      NONINTERACTIVE: '1',
                      PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`,
                    }
                  : process.env,
              })

              let stderr = ''
              child.stderr?.on('data', (chunk) => {
                stderr += String(chunk)
              })
              child.on('error', (err) => {
                resolve(`自动安装 FFmpeg 失败: ${err.message}`)
              })
              child.on('close', (code) => {
                if (code === 0) {
                  resolve(null)
                } else {
                  const lastLine = stderr.trim().split('\n').pop() || `退出码 ${code}`
                  resolve(`自动安装 FFmpeg 失败: ${lastLine}`)
                }
              })
            })

          const installError = await runInstall()
          if (installError) {
            res.end(
              JSON.stringify({
                available: false,
                ffmpegPath: null,
                ffprobePath: null,
                version: null,
                error: installError,
              })
            )
            return
          }

          const foundAfter = findBinary('ffmpeg')
          const probeAfter = findBinary('ffprobe')
          if (!foundAfter) {
            res.end(
              JSON.stringify({
                available: false,
                ffmpegPath: null,
                ffprobePath: null,
                version: null,
                error: 'FFmpeg 安装完成但未在系统路径中检测到',
              })
            )
            return
          }
          const versionMatch = foundAfter.versionLine.match(/^ffmpeg version (\S+)/)
          res.end(
            JSON.stringify({
              available: true,
              ffmpegPath: foundAfter.bin,
              ffprobePath: probeAfter?.bin || null,
              version: versionMatch?.[1] || foundAfter.versionLine,
              error: null,
            })
          )
          return
        }

        if (pathname === '/__api/video/upload' && req.method === 'POST') {
          try {
            fs.mkdirSync(tempRoot, { recursive: true })
            const fileName = parsed.searchParams.get('fileName') || 'video.mp4'
            const ext = path.extname(fileName).replace(/[^a-zA-Z0-9.]/g, '') || '.mp4'
            const uploadId = `up-${Date.now()}-${seq++}`
            const inputPath = path.join(tempRoot, `${uploadId}${ext}`)
            const writeStream = fs.createWriteStream(inputPath)
            await new Promise<void>((resolve, reject) => {
              req.pipe(writeStream)
              writeStream.on('finish', () => resolve())
              writeStream.on('error', reject)
              req.on('error', reject)
            })
            uploads.set(uploadId, inputPath)
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ uploadId }))
          } catch (err) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ message: err instanceof Error ? err.message : '上传临时文件失败' }))
          }
          return
        }

        if (pathname === '/__api/video/start' && req.method === 'POST') {
          try {
            const body = await readJsonBody<{
              jobId: string
              uploadId?: string
              previewForOutputId?: string
              preset: 'high' | 'balanced' | 'compact'
              stripAudio: boolean
              customFfmpegPath?: string
            }>(req)

            const inputPath = body.previewForOutputId
              ? outputs.get(body.previewForOutputId)
              : uploads.get(body.uploadId ?? '')
            if (!inputPath || !fs.existsSync(inputPath)) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ message: body.previewForOutputId
                ? '找不到待预览的视频文件'
                : '未找到待压缩的视频文件' }))
              return
            }

            const ffmpegFound = findBinary('ffmpeg', body.customFfmpegPath)
            if (!ffmpegFound) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ message: '未找到可用的 FFmpeg，请先安装或在设置中指定路径' }))
              return
            }
            const ffprobeFound = findBinary('ffprobe', body.customFfmpegPath)
            const inputProbe = probeVideo(ffprobeFound?.bin || null, inputPath)
            const alpha = inputProbe.alpha ?? probeAlphaWithFfmpeg(ffmpegFound.bin, inputPath)
            const keepMov = alpha.present && !body.previewForOutputId && path.extname(inputPath).toLowerCase() === '.mov'
            const outputFormat = keepMov ? 'mov' : alpha.present ? 'webm' : 'mp4'

            const outputId = `out-${Date.now()}-${seq++}`
            const outputPath = path.join(tempRoot, `${outputId}.${outputFormat}`)

            const presetMap = {
              high: {
                scale: '',
                crf: '21',
                proresQuality: '4',
                preset: 'medium',
                audioBitrate: '192k',
              },
              balanced: {
                scale: "scale='if(gte(iw,ih),min(iw,1920),-2)':'if(gte(iw,ih),-2,min(ih,1920))'",
                crf: '26',
                proresQuality: '8',
                preset: 'medium',
                audioBitrate: '128k',
              },
              compact: {
                scale: "scale='if(gte(iw,ih),min(iw,1280),-2)':'if(gte(iw,ih),-2,min(ih,1280))'",
                crf: '31',
                proresQuality: '12',
                preset: 'slow',
                audioBitrate: '96k',
              },
            } as const
            const cfg = presetMap[body.preset] || presetMap.balanced
            const pad = 'pad=ceil(iw/2)*2:ceil(ih/2)*2'
            const resize = cfg.scale ? `${cfg.scale},${pad}` : pad

            let videoArgs: string[]
            if (keepMov) {
              videoArgs = [
                ...(cfg.scale ? ['-vf', cfg.scale] : []),
                '-c:v', 'prores_ks', '-profile:v', '4444', '-qscale:v', cfg.proresQuality,
                '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-movflags', '+faststart',
              ]
            } else if (alpha.present) {
              videoArgs = [
                '-vf', `format=yuva420p,${resize}:color=black@0`,
                '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', cfg.crf,
                '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuva420p',
              ]
            } else {
              videoArgs = [
                '-vf', resize, '-c:v', 'libx264', '-crf', cfg.crf, '-preset', cfg.preset,
                '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
              ]
            }
            const audioEncoder = outputFormat === 'webm' ? 'libopus' : 'aac'
            const args = [
              '-y',
              ...(alpha.decoder ? ['-c:v', alpha.decoder] : []),
              '-i',
              inputPath,
              ...(alpha.present ? ['-map', '0:V:0', '-map', '0:a:0?'] : []),
              ...videoArgs,
              ...(body.stripAudio ? ['-an'] : ['-c:a', audioEncoder, '-b:a', cfg.audioBitrate]),
            ]

            spawnFfmpegJob({
              jobId: body.jobId,
              ffmpegBin: ffmpegFound.bin,
              ffprobeBin: ffprobeFound?.bin || null,
              args,
              outputId,
              outputPath,
              outputFormat,
              inputProbe,
              usedRemux: false,
            })

            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ started: true }))
          } catch (err) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ message: err instanceof Error ? err.message : '启动压缩失败' }))
          }
          return
        }

        if (pathname === '/__api/video/convert' && req.method === 'POST') {
          try {
            const body = await readJsonBody<{
              jobId: string
              uploadId: string
              targetFormat: 'mp4' | 'mov' | 'mkv' | 'webm' | 'gif' | 'mp3'
              fastRemux: boolean
              customFfmpegPath?: string
            }>(req)

            const inputPath = uploads.get(body.uploadId)
            if (!inputPath || !fs.existsSync(inputPath)) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ message: '未找到待转换的视频文件' }))
              return
            }

            const ffmpegFound = findBinary('ffmpeg', body.customFfmpegPath)
            if (!ffmpegFound) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ message: '未找到可用的 FFmpeg，请先安装或在设置中指定路径' }))
              return
            }
            const ffprobeFound = findBinary('ffprobe', body.customFfmpegPath)
            const inputProbe = probeVideo(ffprobeFound?.bin || null, inputPath)

            if (body.targetFormat === 'mp3' && !inputProbe.hasAudio) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ message: '该文件不包含音轨，无法提取为 MP3' }))
              return
            }

            const outputId = `out-${Date.now()}-${seq++}`
            const outputPath = path.join(tempRoot, `${outputId}.${body.targetFormat}`)

            const isH264 = inputProbe.codec === 'h264'
            const isHevc = inputProbe.codec === 'hevc'
            const isAacOrNone = !inputProbe.hasAudio || inputProbe.audioCodec === 'aac'
            const canRemux =
              body.fastRemux &&
              (body.targetFormat === 'mp4' || body.targetFormat === 'mov'
                ? isH264 && isAacOrNone
                : body.targetFormat === 'mkv'
                  ? isH264 || isHevc
                  : false)

            const args: string[] = ['-y', '-i', inputPath]
            let usedRemux = false

            if (body.targetFormat === 'mp4' || body.targetFormat === 'mov') {
              if (canRemux) {
                usedRemux = true
                args.push('-c', 'copy', '-movflags', '+faststart')
              } else {
                args.push(
                  '-vf',
                  'pad=ceil(iw/2)*2:ceil(ih/2)*2',
                  '-c:v',
                  'libx264',
                  '-crf',
                  '22',
                  '-preset',
                  'medium',
                  '-pix_fmt',
                  'yuv420p',
                  '-movflags',
                  '+faststart',
                  '-c:a',
                  'aac',
                  '-b:a',
                  '160k'
                )
              }
            } else if (body.targetFormat === 'mkv') {
              if (canRemux) {
                usedRemux = true
                args.push('-c', 'copy')
              } else {
                args.push(
                  '-vf',
                  'pad=ceil(iw/2)*2:ceil(ih/2)*2',
                  '-c:v',
                  'libx264',
                  '-crf',
                  '22',
                  '-preset',
                  'medium',
                  '-pix_fmt',
                  'yuv420p',
                  '-c:a',
                  'aac',
                  '-b:a',
                  '160k'
                )
              }
            } else if (body.targetFormat === 'webm') {
              args.push(
                '-vf',
                'pad=ceil(iw/2)*2:ceil(ih/2)*2',
                '-c:v',
                'libvpx-vp9',
                '-crf',
                '30',
                '-b:v',
                '0',
                '-deadline',
                'good',
                '-cpu-used',
                '4',
                '-pix_fmt',
                'yuv420p',
                '-c:a',
                'libopus',
                '-b:a',
                '128k'
              )
            } else if (body.targetFormat === 'gif') {
              args.push(
                '-vf',
                "fps=12,scale='min(640,iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3",
                '-loop',
                '0'
              )
            } else if (body.targetFormat === 'mp3') {
              args.push('-vn', '-c:a', 'libmp3lame', '-q:a', '2')
            }

            spawnFfmpegJob({
              jobId: body.jobId,
              ffmpegBin: ffmpegFound.bin,
              ffprobeBin: ffprobeFound?.bin || null,
              args,
              outputId,
              outputPath,
              outputFormat: body.targetFormat,
              inputProbe,
              usedRemux,
            })

            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ started: true }))
          } catch (err) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ message: err instanceof Error ? err.message : '启动转换失败' }))
          }
          return
        }

        if (pathname === '/__api/video/status' && req.method === 'GET') {
          const jobId = parsed.searchParams.get('jobId') || ''
          const job = jobs.get(jobId)
          res.setHeader('Content-Type', 'application/json')
          if (!job) {
            res.statusCode = 404
            res.end(JSON.stringify({ status: 'error', error: '任务不存在' }))
            return
          }
          res.end(
            JSON.stringify({
              status: job.status,
              progress: job.progress,
              speed: job.speed,
              result: job.result,
              error: job.error,
            })
          )
          return
        }

        if (pathname === '/__api/video/download' && req.method === 'GET') {
          const outputId = parsed.searchParams.get('outputId') || ''
          const filePath = outputs.get(outputId)
          if (!filePath || !fs.existsSync(filePath)) {
            res.statusCode = 404
            res.end('Output file not found')
            return
          }
          const ext = path.extname(filePath).toLowerCase()
          const filename = parsed.searchParams.get('filename') || `compressed${ext}`
          const mimeMap: Record<string, string> = {
            '.mp4': 'video/mp4',
            '.mov': 'video/quicktime',
            '.mkv': 'video/x-matroska',
            '.webm': 'video/webm',
            '.gif': 'image/gif',
            '.mp3': 'audio/mpeg',
          }
          res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream')
          res.setHeader('Content-Length', String(fs.statSync(filePath).size))
          if (parsed.searchParams.get('inline') !== '1') {
            res.setHeader(
              'Content-Disposition',
              `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`
            )
          }
          fs.createReadStream(filePath).pipe(res)
          return
        }

        if (pathname === '/__api/video/cleanup' && req.method === 'POST') {
          try {
            const body = await readJsonBody<{
              jobId?: string
              uploadId?: string
              outputId?: string
            }>(req)
            if (body.jobId) {
              const job = jobs.get(body.jobId)
              if (job?.child && !job.child.killed) {
                job.child.kill('SIGKILL')
              }
              jobs.delete(body.jobId)
            }
            if (body.uploadId) {
              const p = uploads.get(body.uploadId)
              uploads.delete(body.uploadId)
              if (p && fs.existsSync(p)) fs.unlinkSync(p)
            }
            if (body.outputId) {
              const p = outputs.get(body.outputId)
              outputs.delete(body.outputId)
              if (p && fs.existsSync(p)) fs.unlinkSync(p)
            }
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true }))
          } catch {
            res.statusCode = 500
            res.end(JSON.stringify({ ok: false }))
          }
          return
        }

        next()
      })
    },
  }
}

/**
 * Dev-only middleware returning authoritative Beijing (UTC+8) network time
 * without browser CORS limitations. Returns 503 when offline so client falls back.
 */
function beijingTimeDevProxy(): Plugin {
  async function probeNetworkUtcMs(): Promise<{ utcMs: number; source: string } | null> {
    const parseJsonTime = async (
      url: string,
      source: string,
      extract: (json: Record<string, unknown>) => number | null
    ) => {
      const t0 = Date.now()
      const resp = await fetch(url, { signal: AbortSignal.timeout(2500) })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const json = (await resp.json()) as Record<string, unknown>
      const t1 = Date.now()
      const utcMs = extract(json)
      if (!utcMs || !Number.isFinite(utcMs)) throw new Error('Invalid time payload')
      return { utcMs: utcMs + Math.round((t1 - t0) / 2), source }
    }

    const parseHeaderDate = async (url: string, source: string) => {
      const t0 = Date.now()
      const resp = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2500) })
      const dateStr = resp.headers.get('date')
      const t1 = Date.now()
      const parsed = dateStr ? Date.parse(dateStr) : NaN
      if (!Number.isFinite(parsed)) throw new Error('Missing Date header')
      return { utcMs: parsed + 500 + Math.round((t1 - t0) / 2), source }
    }

    const probes: Array<() => Promise<{ utcMs: number; source: string }>> = [
      () =>
        parseJsonTime('https://f.m.suning.com/api/ct.do', 'suning', (j) =>
          typeof j.currentTime === 'number' ? j.currentTime : null
        ),
      () =>
        parseJsonTime(
          'https://acs.m.taobao.com/gw/mtop.common.getTimestamp/',
          'taobao',
          (j) => {
            const data = j.data as { t?: string | number } | undefined
            const t = Number(data?.t)
            return Number.isFinite(t) && t > 1e12 ? t : null
          }
        ),
      () => parseHeaderDate('https://www.baidu.com', 'baidu'),
      () =>
        parseJsonTime(
          'https://worldtimeapi.org/api/timezone/Asia/Shanghai',
          'worldtimeapi',
          (j) => (typeof j.unixtime === 'number' ? j.unixtime * 1000 : null)
        ),
    ]

    for (const probe of probes) {
      try {
        return await probe()
      } catch {
        // Try next network time source
      }
    }
    return null
  }

  return {
    name: 'beijing-time-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url || ''
        const pathname = reqUrl.split('?')[0]
        if (pathname === '/__api/calendar/cn-holidays' && req.method === 'GET') {
          const parsed = new URL(reqUrl, 'http://localhost')
          const yearParam = Number(parsed.searchParams.get('year') || '')
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          if (!Number.isInteger(yearParam) || yearParam < 2000 || yearParam > 2100) {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: 'Invalid year' }))
            return
          }

          const urls = [
            `https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/${yearParam}.json`,
            `https://fastly.jsdelivr.net/gh/NateScarlet/holiday-cn@master/${yearParam}.json`,
            `https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/${yearParam}.json`,
            `https://timor.tech/api/holiday/year/${yearParam}`,
          ]

          for (const url of urls) {
            try {
              const upstream = await fetch(url, { signal: AbortSignal.timeout(5000) })
              if (!upstream.ok) continue
              const json = (await upstream.json()) as Record<string, unknown>
              if ('days' in json || 'holiday' in json) {
                res.statusCode = 200
                res.end(JSON.stringify({ ok: true, data: json }))
                return
              }
            } catch {
              // Try next holiday source
            }
          }

          res.statusCode = 503
          res.end(JSON.stringify({ ok: false }))
          return
        }

        if (pathname !== '/__api/time/beijing' || req.method !== 'GET') {
          return next()
        }

        const result = await probeNetworkUtcMs()
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        if (!result) {
          res.statusCode = 503
          res.end(JSON.stringify({ ok: false }))
          return
        }
        res.statusCode = 200
        res.end(JSON.stringify({ ok: true, utcMs: result.utcMs, source: result.source }))
      })
    },
  }
}
