import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, readdir, writeFile, chmod, stat, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createSetup, findPackage } from './setup.mjs'
import { describeHost } from './platform.mjs'

// Hệ đang chạy là thật (công cụ giải nén, đuôi tệp); chỉ cố định loại chip.
const host = { ...describeHost(), arch: 'aarch64', abi: 'arm64-v8a', cpu: 'arm64', hasEmulator: true, hasTools: true }
const x = host.suffix
const zip = (src, name, out) => process.platform === 'win32' ? execFileSync(join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', out, '-C', src, name])
  : process.platform === 'darwin' ? execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', join(src, name), out]) : execFileSync('zip', ['-qr', out, name], { cwd: src })
// Kho giả: ba gói nhỏ, máy chủ có thể cắt ngang, chậm hoặc trả tệp hỏng.
async function world(t, mode = {}) {
  const root = await mkdtemp(join(tmpdir(), 'android-sim-'))
  const zips = {}
  for (const [name, proof] of [['platform-tools', `adb${x}`], ['emulator', `emulator${x}`], ['arm64-v8a', 'system.img']]) {
    const src = join(root, 'src', name); await mkdir(src, { recursive: true })
    await writeFile(join(src, proof), Buffer.alloc(40000, name)); await chmod(join(src, proof), 0o755)
    await writeFile(join(src, 'noise'), Buffer.from(Array.from({ length: 60000 }, (_, i) => (i * 7919) % 251)))
    zip(join(root, 'src'), name, join(root, `${name}.zip`))
    zips[`${name}.zip`] = await readFile(join(root, `${name}.zip`))
  }
  const pkg = (path, name, channel = 0) => `<remotePackage path="${path}"><uses-license ref="lic"/><channelRef ref="channel-${channel}"/><archives><archive><complete><size>${zips[name].length}</size><checksum type="sha1">${createHash('sha1').update(zips[name]).digest('hex')}</checksum><url>${name}</url></complete></archive></archives></remotePackage>`
  const xml = (...p) => `<license id="lic" type="text">Điều khoản &lt;A&gt;</license>${p.join('')}`
  const hits = []
  const server = createServer((q, r) => {
    hits.push(`${q.url} ${q.headers.range ?? ''}`.trim())
    if (q.url.endsWith('repository2-3.xml')) return r.end(xml(pkg('emulator', 'platform-tools.zip', 2), pkg('platform-tools', 'platform-tools.zip'), pkg('emulator', 'emulator.zip')))
    if (q.url.endsWith('sys-img2-3.xml')) return r.end(xml(pkg('system-images;android-36;google_apis;arm64-v8a', 'arm64-v8a.zip')))
    let body = zips[q.url.split('/').at(-1)]
    if (mode.hang) { r.writeHead(200); return r.write(body.subarray(0, 100)) }
    if (mode.corrupt) body = Buffer.alloc(body.length, 1)
    const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0)
    r.writeHead(from ? 206 : 200)
    if (mode.cut && !from) return r.write(body.subarray(0, 150), () => setTimeout(() => r.destroy(), 20))
    r.end(body.subarray(from))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  t.after(async () => { server.closeAllConnections(); server.close(); await rm(root, { recursive: true, force: true }) })
  const sdk = join(root, 'sdk'), avdHome = join(root, 'avd')
  return { sdk, avdHome, hits, setup: createSetup({ sdk, avdHome, host, retryMs: 5, base: `http://127.0.0.1:${server.address().port}/` }) }
}
const settle = async setup => { for (let i = 0; i < 500 && setup.isBusy(); i++) await new Promise(r => setTimeout(r, 10)); await new Promise(r => setTimeout(r, 20)); return setup.job() }

test('máy trống: cài đủ ba gói, tạo máy ảo và khởi động', async t => {
  const { sdk, avdHome, setup } = await world(t)
  const plan = await setup.describe('phone')
  assert.equal(plan.items.length, 3); assert.equal(plan.licenses[0].text, 'Điều khoản <A>')
  assert.ok(!existsSync(sdk), 'chưa đồng ý thì chưa ghi gì')
  const booted = []
  await setup.install('phone', ['lic'], a => { booted.push(a) })
  const job = await settle(setup)
  assert.equal(job.phase, 'ready', job.error); assert.deepEqual(booted, ['Phone_API_36'])
  if (!x) assert.ok((await stat(join(sdk, 'emulator/emulator'))).mode & 0o100, 'giữ quyền chạy')
  assert.match(await readFile(join(avdHome, 'Phone_API_36.avd/config.ini'), 'utf8'), /image\.sysdir\.1=system-images[\\/]android-36[\\/]google_apis[\\/]arm64-v8a[\\/]\n/)
  assert.deepEqual((await readdir(sdk)).sort(), ['emulator', 'platform-tools', 'system-images'], 'không để lại tệp tạm')
})
test('chưa đồng ý điều khoản thì không tải', async t => {
  const { setup, hits } = await world(t)
  await assert.rejects(setup.install('phone', [], () => {}), /đồng ý/)
  assert.ok(!hits.some(h => h.includes('.zip')))
})
test('giữ nguyên thứ đã có, máy ảo trùng tên thì đặt tên khác', async t => {
  const { sdk, avdHome, hits, setup } = await world(t)
  for (const f of [`platform-tools/adb${x}`, `emulator/emulator${x}`]) { await mkdir(dirname(join(sdk, f)), { recursive: true }); await writeFile(join(sdk, f), 'cũ') }
  await mkdir(join(avdHome, 'phone_api_36.avd'), { recursive: true })
  await setup.install('phone', ['lic'], () => {})
  const job = await settle(setup)
  assert.equal(job.avd, 'Phone_API_36_2', job.error)
  assert.equal(await readFile(join(sdk, `platform-tools/adb${x}`), 'utf8'), 'cũ')
  assert.equal(hits.filter(h => h.includes('.zip')).length, 1)
})
test('đứt mạng thì tải tiếp phần còn thiếu', async t => {
  const { setup, hits } = await world(t, { cut: true })
  await setup.install('phone', ['lic'], () => {})
  const job = await settle(setup)
  assert.equal(job.phase, 'ready', job.error)
  assert.ok(hits.some(h => /zip bytes=\d+-/.test(h)))
})
test('tệp hỏng thì báo lỗi và không cài', async t => {
  const { sdk, setup } = await world(t, { corrupt: true })
  await setup.install('phone', ['lic'], () => {})
  const job = await settle(setup)
  assert.equal(job.phase, 'failed'); assert.match(job.error, /hỏng/)
  assert.ok(!existsSync(join(sdk, 'platform-tools')))
})
test('huỷ giữa chừng thì dừng và cài lại được', async t => {
  const mode = { hang: true }
  const { sdk, setup } = await world(t, mode)
  await setup.install('phone', ['lic'], () => {})
  await new Promise(r => setTimeout(r, 60)); setup.cancel()
  assert.equal((await settle(setup)).phase, 'cancelled')
  assert.ok(!existsSync(join(sdk, 'platform-tools')))
  mode.hang = false
  await setup.install('phone', ['lic'], () => {})
  assert.equal((await settle(setup)).phase, 'ready')
})
test('chỉ dùng máy thật: cài riêng adb, không tạo máy ảo', async t => {
  const { sdk, avdHome, setup } = await world(t)
  await setup.install('adb', ['lic'], () => assert.fail('không được khởi động máy ảo'))
  const job = await settle(setup)
  assert.equal(job.phase, 'ready', job.error); assert.deepEqual(await readdir(sdk), ['platform-tools']); assert.ok(!existsSync(avdHome))
})
test('chọn đúng gói cho từng hệ', () => {
  const a = (os, arch, n) => `<archive><complete><size>5</size><checksum type="sha1">${'a'.repeat(40)}</checksum><url>${n}.zip</url></complete><host-os>${os}</host-os>${arch ? `<host-arch>${arch}</host-arch>` : ''}</archive>`
  const xml = `<license id="l" type="text">x</license><remotePackage path="emulator"><uses-license ref="l"/><channelRef ref="channel-0"/>${a('linux', 'x64', 'lin')}${a('macosx', 'x64', 'macx')}${a('macosx', 'aarch64', 'maca')}${a('windows', 'x64', 'win')}</remotePackage>`
  const pick = (os, arch) => findPackage(xml, 'emulator', { os, arch }).url
  assert.deepEqual([pick('linux', 'x64'), pick('macosx', 'aarch64'), pick('windows', 'x64')], ['lin.zip', 'maca.zip', 'win.zip'])
  assert.throws(() => pick('windows', 'aarch64'))
})
test('máy ảo tạo xong mà không khởi động được thì báo lý do, không tạo lại', async t => {
  const { avdHome, setup } = await world(t)
  await setup.install('phone', ['lic'], async () => { throw new Error('chưa bật ảo hoá') })
  const job = await settle(setup)
  assert.equal(job.phase, 'ready'); assert.equal(job.warning, 'chưa bật ảo hoá'); assert.equal((await readdir(avdHome)).length, 2)
})
