import type { EngineInterface, Register } from 'claude-code'

const TOOL = 'mcp__android-simulator__open'
const START = 'PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"; command -v node >/dev/null || { echo "Chưa cài Node.js." >&2; exit 5; }; nohup node "$1/server/server.mjs" "$2" >"$2.log" 2>&1 </dev/null &'

/** Địa chỉ trang xem; dùng lại máy chủ đang chạy nếu nó còn trả lời. */
async function viewerUrl($: EngineInterface): Promise<string> {
  const env = await $.process.hookEnv()
  const file = `${env.CLAUDE_PLUGIN_DATA}/server.json`
  const running = async () => {
    try {
      const { url } = JSON.parse(await $.fs.read(file)) as { url: string }
      const { ok } = await $.http.fetch(url, { timeoutMs: 2000 })
      return ok ? url : null
    } catch {
      return null
    }
  }
  const now = await running()
  if (now) return now
  const ran = await $.process.run(['/bin/sh', '-c', START, 'sh', env.CLAUDE_PLUGIN_ROOT ?? '', file])
  if (ran.exitCode !== 0) throw new Error(ran.stderr.trim() || 'Không khởi động được máy chủ.')
  for (let i = 0; i < 20; i++) {
    await $.clock.sleep(200)
    const url = await running()
    if (url) return url
  }
  throw new Error(`Máy chủ không trả lời, xem ${file}.log`)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'android-sim', description: 'Mở Trình mô phỏng Android' })
    await $.tool.register({
      name: 'open',
      searchHint: 'android emulator simulator TV phone screen remote',
      description:
        'Starts the live Android viewer and returns its local URL. Open that URL in the built-in Browser pane so the ' +
        'person sees it. The page streams the device as video, with touch, keyboard, a TV remote, rotate, screenshot, ' +
        'recording and notes; drive it there or with adb. It opens a running emulator by itself; a physical phone ' +
        'only after the person picks it on the page.',
    })
    return next(e)
  })

  on('command.run', { command: 'android-sim' }, async $ => {
    try {
      return { text: `Trình mô phỏng Android: ${await viewerUrl($)}` }
    } catch (error) {
      return { text: `Không mở được: ${(error as Error).message}` }
    }
  })

  on('tool.run', { tool: TOOL }, async $ => {
    try {
      const text = await viewerUrl($)
      return { result: text, content: [{ type: 'text' as const, text }] }
    } catch (error) {
      return { deny: (error as Error).message }
    }
  })
}
