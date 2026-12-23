import type { EngineInterface, Register } from 'claude-code'

const TOOL = 'mcp__android-simulator__open'
// App mở từ Dock hay menu có thể không thấy PATH của terminal, nên thử thêm chỗ cài quen thuộc.
const NODES = ['node', '/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node', 'C:/Program Files/nodejs/node.exe']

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
  let problem = 'Chưa cài Node.js. Cần bản 20 trở lên.'
  let isStarted = false
  for (const node of NODES) {
    // Không có tệp này thì `run` từ chối; chuyển sang chỗ kế tiếp.
    const ran = await $.process.run([node, `${env.CLAUDE_PLUGIN_ROOT}/server/launch.mjs`, file]).catch(() => null)
    if (!ran) continue
    if (ran.exitCode === 0) { isStarted = true; break }
    problem = ran.stderr.trim() || 'Không khởi động được máy chủ.'
  }
  if (!isStarted) throw new Error(problem)
  for (let i = 0; i < 40; i++) {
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
