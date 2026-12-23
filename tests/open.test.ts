import { expect, mock, test } from 'claude-code/testing'

test('khởi động máy chủ một lần rồi dùng lại', async ($, on) => {
  const clock = mock.clock(on)
  let isUp = false
  let starts = 0
  on('command.register', () => ({ value: { command: 'android-sim' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__android-simulator__open' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/mod', CLAUDE_PLUGIN_DATA: '/data' } }))
  on('process.run', (_, e) => {
    // Máy không có `node` trên PATH: phải thử tiếp chỗ cài quen thuộc.
    if (e.argv[0] === 'node') return { deny: 'không có node' }
    expect(e.argv.slice(1)).toEqual(['/mod/server/launch.mjs', '/data/server.json'])
    starts++; isUp = true
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('fs.read', () => isUp ? { value: '{"url":"http://127.0.0.1:5/?k=a"}' } : { deny: 'chưa có' })
  on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: '' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const first = $.command.run({ command: 'android-sim', args: '' } as never)
  await clock.advance(1000)
  expect(((await first) as { text: string }).text.includes('http://127.0.0.1:5/?k=a')).toBe(true)
  await $.command.run({ command: 'android-sim', args: '' } as never)
  expect(starts).toBe(1)
})
