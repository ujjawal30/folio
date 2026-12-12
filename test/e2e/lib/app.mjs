// Launches the built Folio app with the test hooks on, and drives it over the Chrome DevTools Protocol.
// Everything the scenarios need is a method on the object `launchApp` returns, so scenarios stay plain JavaScript
// files: no shell quoting, no copy-pasted CDP boilerplate.
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const projectRoot = resolve(here, '../../..')

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/**
 * Starts the app from `out/` (run `pnpm build` first) with `FOLIO_TEST=1`, a throwaway user-data directory and a
 * debugging port, then connects to its window.
 */
export async function launchApp({ userDataDir, port = 9444, files = [], scale = 0, theme = '' }) {
  const electron = resolve(projectRoot, 'node_modules/electron/dist/electron.exe')
  // A window that is covered, minimised or on a locked screen is throttled by Chromium (animations, resize callbacks and screenshots
  // slow to a crawl), which makes long unattended runs flaky. These switches keep the test window rendering at full speed.
  const unthrottled = ['--disable-features=CalculateNativeWinOcclusion', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling']
  const child = spawn(electron, ['.', `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`, ...unthrottled, ...(scale ? [`--force-device-scale-factor=${scale}`] : []), ...files], {
    cwd: projectRoot,
    env: { ...process.env, FOLIO_TEST: '1' },
    stdio: 'ignore',
    windowsHide: false
  })
  let exited = false
  child.on('exit', () => (exited = true))

  let page
  for (let attempt = 0; attempt < 80 && !page; attempt++) {
    await sleep(500)
    if (exited) throw new Error('The app exited while starting.')
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      page = targets.find((target) => target.type === 'page')
    } catch {
      // Not listening yet.
    }
  }
  if (!page) {
    child.kill()
    throw new Error('The app did not open its debugging port.')
  }

  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((done, fail) => {
    ws.onopen = done
    ws.onerror = () => fail(new Error('Could not connect to the app window.'))
  })
  let nextId = 0
  const waiting = new Map()
  /** Uncaught exceptions and console errors from the page, for the "no errors" check at the end of a run. */
  const errors = []
  ws.onmessage = (message) => {
    const data = JSON.parse(message.data)
    if (data.id && waiting.has(data.id)) {
      waiting.get(data.id)(data)
      waiting.delete(data.id)
    } else if (data.method === 'Runtime.exceptionThrown') {
      errors.push(data.params.exceptionDetails?.exception?.description ?? data.params.exceptionDetails?.text ?? 'exception')
    } else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
      errors.push(data.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '))
    }
  }
  // A page that stops answering (a render loop) must fail the run, not hang it.
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      const id = ++nextId
      const timer = setTimeout(() => {
        waiting.delete(id)
        fail(new Error(`The page did not answer ${method} within 30 s (it may be stuck in a loop).`))
      }, 30_000)
      waiting.set(id, (message) => {
        clearTimeout(timer)
        done(message)
      })
      ws.send(JSON.stringify({ id, method, params }))
    })
  await send('Runtime.enable')
  await send('Page.enable')

  const app = {
    port,
    errors,
    /** Runs an expression (or async function body, see `run`) in the page and returns its JSON value. Throws on page errors. */
    async eval(expression) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (result.result?.exceptionDetails) {
        const details = result.result.exceptionDetails
        throw new Error(details.exception?.description ?? details.text ?? 'Script error')
      }
      return result.result?.result?.value
    },
    /** Runs `fn` in the page with `arg` (JSON) and returns its result. `fn` must be self-contained. */
    run(fn, arg) {
      return app.eval(`(${fn.toString()})(${JSON.stringify(arg ?? null)})`)
    },
    async waitFor(fn, arg, { timeout = 15000, interval = 150 } = {}) {
      const start = Date.now()
      let last
      while (Date.now() - start < timeout) {
        last = await app.run(fn, arg)
        if (last) return last
        await sleep(interval)
      }
      throw new Error(`Timed out waiting for: ${fn.toString().slice(0, 140)}`)
    },
    sleep,
    /** A real mouse click at CSS pixel coordinates. */
    async click(x, y) {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, buttons: type === 'mouseReleased' ? 0 : 1 })
      }
    },
    /** Types text into the focused element, as the keyboard would. */
    async type(text) {
      await send('Input.insertText', { text })
    },
    /** Types text key by key (keydown, keypress, keyup), so the app's own key handlers see it. */
    async typeKeys(text) {
      for (const ch of text) {
        const key = { key: ch, text: ch, unmodifiedText: ch, code: /[a-z]/i.test(ch) ? `Key${ch.toUpperCase()}` : ch === ' ' ? 'Space' : undefined }
        await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, code: key.code })
      }
    },
    /** A real mouse drag between two CSS pixel points. */
    async drag(x1, y1, x2, y2) {
      const move = (x, y, type, buttons) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1, buttons })
      await move(x1, y1, 'mouseMoved', 0)
      await move(x1, y1, 'mousePressed', 1)
      for (let i = 1; i <= 6; i++) await move(x1 + ((x2 - x1) * i) / 6, y1 + ((y2 - y1) * i) / 6, 'mouseMoved', 1)
      await move(x2, y2, 'mouseReleased', 0)
    },
    /** Saves a screenshot of the window, or of one region of it (`clip`: x, y, width, height in CSS pixels). */
    async screenshot(path, clip) {
      const result = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, Buffer.from(result.result.data, 'base64'))
    },
    async setColorScheme(scheme) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] })
    },
    /** Makes the page lay out as if the window were this size (CSS pixels). The window itself, and screenshots, keep their size. */
    async setViewport(width, height, deviceScaleFactor = 0) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
      await sleep(400)
    },
    async clearViewport() {
      await send('Emulation.clearDeviceMetricsOverride')
      await sleep(400)
    },
    async reload() {
      await send('Page.reload')
      await app.waitFor(() => !!window.__studio && !!document.querySelector('[role="tab"]'), null, { timeout: 30000 })
    },
    async close() {
      try {
        ws.close()
      } catch {
        // Already closed.
      }
      if (!exited) {
        // Only the process this run started, and its children.
        try {
          execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
        } catch {
          child.kill()
        }
      }
    }
  }

  await app.waitFor(() => !!window.__studio && !!document.querySelector('[role="tab"]'), null, { timeout: 40000 })
  if (theme) await app.eval(`window.api.setThemeSource(${JSON.stringify(theme)})`)
  return app
}
