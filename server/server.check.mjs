// Chạy máy chủ thật trên hệ đang dùng, đúng cách plugin khởi động nó.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const wait = ms => new Promise(r => setTimeout(r, ms))
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test('khởi động, chặn người lạ, trả trạng thái', async t => {
  const root = await mkdtemp(join(tmpdir(), 'android sim ấ-'))
  const file = join(root, 'server.json')
  const start = Date.now()
  execFileSync(process.execPath, [fileURLToPath(new URL('./launch.mjs', import.meta.url)), file], { env: { ...process.env, ANDROID_HOME: join(root, 'sdk'), ANDROID_AVD_HOME: join(root, 'avd') } })
  assert.ok(Date.now() - start < 5000, 'lệnh khởi động phải thoát ngay')
  let info
  for (let i = 0; i < 50 && !info; i++) { await wait(200); info = await readFile(file, 'utf8').then(JSON.parse).catch(() => null) }
  assert.ok(info, await readFile(`${file}.log`, 'utf8').catch(() => 'không có nhật ký'))
  t.after(async () => { try { process.kill(info.pid) } catch {} await wait(500); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) })
  const url = new URL(info.url), post = async (name, body = {}) => { const r = await fetch(`${url.origin}/${name}${url.search}`, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, data: await r.json() } }

  const page = await fetch(info.url); assert.equal(page.status, 200); assert.match(await page.text(), /Trình mô phỏng Android/)
  assert.equal((await fetch(`${url.origin}/?k=sai`)).status, 403)
  const foreign = await new Promise((resolve, reject) => request({ host: '127.0.0.1', port: url.port, path: `/${url.search}`, headers: { host: 'evil.example' } }, r => { r.resume(); resolve(r.statusCode) }).on('error', reject).end())
  assert.equal(foreign, 403)
  const state = await post('state'); assert.equal(state.status, 200, state.data.error); assert.ok(Array.isArray(state.data.devices)); assert.deepEqual(state.data.avds, [])
  assert.equal((await post('note', { png: 'AAAAAAAA' })).status, 500)
  // Chỉ thử chép ảnh trên máy CI, để không thay clipboard của người đang làm việc.
  if (process.env.CI) {
    const note = await post('note', { png: PIXEL }); assert.equal(note.status, 200, note.data.error)
    if (note.data.path) { assert.ok(existsSync(note.data.path)); await rm(note.data.path) } else assert.notEqual(process.platform, 'linux')
  }
})
