// Máy chủ cục bộ: chuyển luồng H.264 của thiết bị sang trang xem và nhận thao tác.
// Chỉ nghe ở 127.0.0.1 và mọi yêu cầu phải có khoá trong URL.
import { createServer } from 'node:http'
import { spawn, execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, writeFile, stat, unlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { checkAcceleration, copyImage, describeHost, desktopFolder } from './platform.mjs'
import { splitter } from './h264.mjs'
import { createTouch } from './touch.mjs'
import { createKeys, createRemote } from './keys.mjs'
import { createSetup } from './setup.mjs'
import { createConnector, isWireless } from './connect.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const host = describeHost()
const EMULATOR = host.emulator
const setup = createSetup({ sdk: host.sdk, avdHome: host.avdHome, host })
let desktop
const onDesktop = async name => join(await (desktop ??= desktopFolder(host)), name)
const infoFile = process.argv[2]
const token = randomBytes(18).toString('hex')

const run = (file, args, options = {}) => new Promise((resolve, reject) =>
  execFile(file, args, { timeout: 15000, maxBuffer: 64 << 20, windowsHide: true, ...options }, (error, stdout, stderr) =>
    error ? reject(new Error(String(stderr).trim() || error.message)) : resolve(stdout)))
const adb = (serial, ...args) => run(host.adb(), ['-s', serial, ...args])

const connector = createConnector({ adb: (...args) => run(host.adb(), args), devices: () => devices() })

async function devices() {
  if (!existsSync(host.adb())) return []
  const text = await run(host.adb(), ['devices', '-l'])
  return text.split('\n').slice(1).flatMap(line => {
    const m = /^(\S+)\s+(device|offline|unauthorized|no permissions)\b(.*)$/.exec(line.trim())
    if (!m) return []
    const isEmulator = m[1].startsWith('emulator-')
    return [{ serial: m[1], state: m[2], isEmulator, isWireless: isWireless(m[1]), name: (/model:(\S+)/.exec(m[3])?.[1] ?? m[1]).replaceAll('_', ' ') }]
  })
}
// Tên dễ đọc và phiên bản Android, hỏi một lần cho mỗi thiết bị.
const traits = new Map()
async function describe(device) {
  if (device.state !== 'device') { traits.delete(device.serial); return device }
  if (!traits.has(device.serial)) {
    const [version, features, usage, avd] = await Promise.all([
      adb(device.serial, 'shell', 'getprop ro.build.version.release').catch(() => ''),
      adb(device.serial, 'shell', 'pm list features').catch(() => ''),
      adb(device.serial, 'shell', 'input 2>&1; true').catch(() => ''),
      device.isEmulator ? adb(device.serial, 'emu', 'avd', 'name').catch(() => '') : '',
    ])
    // Máy đang khởi động chưa trả lời đủ thì để lần sau hỏi lại.
    if (!version.trim() || !features.trim()) return device
    traits.set(device.serial, {
      version: version.trim(),
      // Không đọc được thì coi như máy mới, vì đó là trường hợp thường gặp.
      hasMotion: !usage.includes('swipe') || usage.includes('motionevent'),
      hasDuration: usage.includes('--duration'),
      isTv: /android\.software\.leanback|android\.hardware\.type\.television/.test(features),
      ...(avd ? { avd: avd.split('\n')[0].trim(), name: avd.split('\n')[0].trim().replaceAll('_', ' ') } : {}),
    })
  }
  return { ...device, ...traits.get(device.serial) }
}
async function avds() {
  if (!existsSync(EMULATOR)) return []
  const text = await run(EMULATOR, ['-list-avds']).catch(() => '')
  return text.split('\n').map(l => l.trim()).filter(l => /^[\w.-]+$/.test(l))
}
async function known(serial) {
  if (!(await devices()).some(d => d.serial === serial && d.state === 'device')) throw new Error('Không thấy thiết bị này.')
  return serial
}
async function screenSize(serial) {
  const text = await adb(serial, 'shell', 'dumpsys window displays | grep -m1 -o "cur=[0-9]*x[0-9]*"')
  const m = /cur=(\d+)x(\d+)/.exec(text)
  if (!m) throw new Error('Không đọc được kích thước màn hình.')
  return { width: +m[1], height: +m[2] }
}

// Mỗi thiết bị một shell mở sẵn; lệnh sau chờ lệnh trước, và chỉ giữ MOVE mới nhất.
const shells = new Map()
function shellFor(serial) {
  let s = shells.get(serial)
  if (s) return s
  const child = spawn(host.adb(), ['-s', serial, 'shell'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  s = { queue: [], isBusy: false, child }
  let seen = ''
  const next = () => {
    let job = s.queue.shift()
    // Phím của remote ảo không qua shell này, nhưng vẫn đợi đúng lượt.
    while (typeof job?.command === 'function') { job.command(); job = s.queue.shift() }
    s.isBusy = !!job
    if (job) child.stdin.write(`${job.command} </dev/null >/dev/null 2>&1; echo __done__\n`)
  }
  s.push = (command, isMove = false) => {
    if (isMove && s.queue.at(-1)?.isMove) s.queue.pop()
    s.queue.push({ command, isMove })
    if (!s.isBusy) next()
  }
  s.touch = createTouch({ push: s.push, hasMotion: () => traits.get(serial)?.hasMotion ?? true })
  const remote = createRemote({
    open: command => spawn(host.adb(), ['-s', serial, 'shell', command], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }),
    run: command => adb(serial, 'shell', command),
    isTv: !!traits.get(serial)?.isTv,
  })
  s.keys = createKeys({ push: s.push, isBusy: () => s.isBusy, remote, hasDuration: () => !!traits.get(serial)?.hasDuration })
  child.stdout.on('data', data => {
    seen += data
    while (seen.includes('__done__')) { seen = seen.slice(seen.indexOf('__done__') + 8); next() }
  })
  child.stdin.on('error', () => {})
  const drop = () => { if (shells.get(serial) === s) shells.delete(serial); s.keys.close() }
  child.on('error', drop)
  child.on('exit', drop)
  shells.set(serial, s)
  return s
}
const quote = text => `'${text.replaceAll("'", `'\\''`)}'`

function input(serial, event, size) {
  const shell = shellFor(serial)
  if (event.type === 'keydown') return shell.keys.press(event.key)
  if (event.type === 'keyup') return shell.keys.release(event.key)
  if (event.type === 'text') {
    if (typeof event.text !== 'string' || !/^[\x20-\x7e]{1,500}$/.test(event.text)) throw new Error('Chỉ gõ được chữ không dấu.')
    return shell.push(`input text ${quote(event.text.replaceAll(' ', '%s'))}`)
  }
  const at = (part, full) => Math.round(Math.min(1, Math.max(0, Number(part))) * (full - 1))
  const x = at(event.x, size.width), y = at(event.y, size.height)
  if (!['down', 'move', 'up'].includes(event.type) || !Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Thao tác không hợp lệ.')
  shell.touch(event.type, x, y, size)
}

const sizes = new Map()
// Máy không mã hoá được video (thường là Android cũ); xem chúng bằng ảnh chụp liên tục.
const noVideo = new Set()
let viewers = 0
let lastSeen = Date.now()

async function stream(request, response, serial) {
  await known(serial)
  const size = await screenSize(serial)
  sizes.set(serial, size)
  const scale = Math.min(1, 1280 / Math.max(size.width, size.height))
  const even = n => Math.round((n * scale) / 8) * 8
  response.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-size': `${size.width}x${size.height}` })
  response.flushHeaders()
  response.socket?.setNoDelay(true)
  viewers++
  let isOver = false, stop = () => {}
  const end = () => {
    if (isOver) return
    isOver = true
    viewers--; lastSeen = Date.now()
    clearInterval(watch); stop(); response.end()
    // Trang đóng giữa lúc đang giữ thì không còn ai báo thả phím.
    shells.get(serial)?.keys.releaseAll()
  }
  response.on('close', end)
  // Xoay màn hình đổi kích thước: đóng luồng để trang nối lại theo cỡ mới.
  const watch = setInterval(async () => {
    const now = await screenSize(serial).catch(() => null)
    if (now && (now.width !== size.width || now.height !== size.height)) end()
  }, 2000)
  const send = (data, kind) => {
    const head = Buffer.alloc(5)
    head.writeUInt32BE(data.length, 0)
    head[4] = kind
    return response.write(Buffer.concat([head, data]))
  }
  if (noVideo.has(serial)) return snapshots(serial, send, () => isOver, end)
  let hasPicture = false
  const child = spawn(host.adb(), ['-s', serial, 'exec-out',
    `screenrecord --output-format=h264 --size ${even(size.width)}x${even(size.height)} --bit-rate 8000000 --time-limit 180 -`],
  { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
  const split = splitter((data, isKey) => {
    // Trang xem chậm thì đóng luồng để nó nối lại, thay vì dồn hình cũ.
    if (response.writableLength > 8 << 20) return child.kill()
    hasPicture = true
    send(data, isKey ? 1 : 0)
  }, serial.startsWith('emulator-') ? 25 : 60, () => child.kill())
  child.stdout.on('data', split.push)
  stop = () => { split.stop(); child.kill() }
  child.on('error', end)
  child.on('exit', () => {
    split.stop()
    if (hasPicture || isOver) return end()
    snapshots(serial, send, () => isOver, end)
  })
}

// Kiểu gói 2 là một ảnh PNG trọn vẹn. Ảnh giống ảnh trước thì không gửi lại.
async function snapshots(serial, send, isOver, end) {
  let last = null
  while (!isOver()) {
    const started = Date.now()
    const png = await run(host.adb(), ['-s', serial, 'exec-out', 'screencap', '-p'], { encoding: 'buffer' }).catch(() => null)
    if (!png || png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) return end()
    noVideo.add(serial)
    if (!isOver() && !last?.equals(png)) { last = png; if (!send(png, 2)) await new Promise(r => setTimeout(r, 200)) }
    await new Promise(r => setTimeout(r, Math.max(20, 80 - (Date.now() - started))))
  }
}

const recordings = new Map()
const stamp = () => {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString()
  return `${d.slice(0, 10)} ${d.slice(11, 19).replaceAll(':', '.')}`
}
const actions = {
  async state() {
    const [found, names] = await Promise.all([devices(), avds()])
    const list = await Promise.all(found.map(describe))
    // Máy ảo đang bật nhưng chưa trả lời tên thì chưa liệt kê, tránh bật nó lần hai.
    const isUnsure = list.some(d => d.isEmulator && !d.avd)
    return { devices: list, avds: isUnsure ? [] : names.filter(n => !list.some(d => d.avd === n)), job: setup.job() }
  },
  async info({ serial }) {
    const device = await describe({ serial: await known(serial), state: 'device', isEmulator: serial.startsWith('emulator-') })
    // Remote ảo cần chừng một giây để sẵn sàng; mở trước để lần bấm đầu đã giữ được.
    if (device.isTv) shellFor(serial).keys.prepare()
    return { isTv: !!device.isTv, isRecording: recordings.has(serial) }
  },
  async input({ serial, events }) {
    const size = sizes.get(serial)
    if (!size || !Array.isArray(events)) throw new Error('Chưa mở màn hình thiết bị này.')
    for (const event of events.slice(0, 200)) input(serial, event, size)
    return {}
  },
  async boot({ avd }) {
    if (!(await avds()).includes(avd)) throw new Error('Không có máy ảo này.')
    await checkAcceleration(host)
    const child = spawn(EMULATOR, ['-avd', avd, '-no-window'], { detached: true, windowsHide: true, stdio: 'ignore', env: { ...process.env, ANDROID_SDK_ROOT: host.sdk, ANDROID_AVD_HOME: host.avdHome } })
    child.on('error', () => {})
    child.unref()
    return {}
  },
  // Xem trước dung lượng và điều khoản; chỉ `install` mới tải, sau khi người dùng đồng ý.
  // Kết nối máy thật: chỉ chạy khi người dùng mở hộp kết nối và bấm nút.
  async nearby() {
    if (!existsSync(host.adb())) return { isMissing: true, devices: [], found: [] }
    const now = await connector.nearby()
    return { ...now, devices: await Promise.all(now.devices.map(describe)) }
  },
  connect: ({ address }) => connector.connect(address),
  pair: ({ address, code }) => connector.pair(address, code),
  disconnect: ({ serial }) => connector.disconnect(serial),
  setup: ({ kind }) => setup.describe(kind),
  install: ({ kind, licenses }) => setup.install(kind, licenses, avd => actions.boot({ avd })),
  async job() { return { job: setup.job() } },
  async cancel() { setup.cancel(); return {} },
  async rotate({ serial }) {
    if (!serial?.startsWith('emulator-')) throw new Error('Chỉ xoay được máy ảo.')
    // Máy ảo mới tạo thường tắt tự xoay, khi đó hình vẫn đứng dù máy đã nghiêng.
    await adb(serial, 'shell', 'settings put system accelerometer_rotation 1')
    await adb(serial, 'emu', 'rotate')
    return {}
  },
  async shot({ serial }) {
    const png = await run(host.adb(), ['-s', await known(serial), 'exec-out', 'screencap', '-p'], { encoding: 'buffer' })
    const path = await onDesktop(`Android ${stamp()}.png`)
    await writeFile(path, png)
    return { path }
  },
  async record({ serial }) {
    const running = recordings.get(serial)
    if (!running) {
      if (noVideo.has(serial)) throw new Error('Máy này không mã hoá được video nên không quay được. Bạn vẫn chụp ảnh được.')
      await known(serial)
      const file = `/sdcard/claude-${Date.now()}.mp4`
      const pid = (await adb(serial, 'shell', `nohup screenrecord --time-limit 180 ${file} >/dev/null 2>&1 & echo $!`)).trim()
      if (!/^\d+$/.test(pid)) throw new Error('Không quay được màn hình.')
      recordings.set(serial, { file, pid })
      return { isRecording: true }
    }
    recordings.delete(serial)
    await adb(serial, 'shell', `kill -2 ${running.pid} 2>/dev/null; n=0; while kill -0 ${running.pid} 2>/dev/null && [ $n -lt 20 ]; do n=$((n+1)); sleep 0.25; done`)
    const path = await onDesktop(`Android ${stamp()}.mp4`)
    await adb(serial, 'pull', running.file, path)
    await adb(serial, 'shell', `rm ${running.file}`)
    if (!(await stat(path)).size) throw new Error('Video trống.')
    return { isRecording: false, path }
  },
  async note({ png }) {
    const data = Buffer.from(String(png), 'base64')
    if (data.readUInt32BE(0) !== 0x89504e47) throw new Error('Ảnh không hợp lệ.')
    // Chép bằng công cụ của máy: trình duyệt nhúng có thể chặn trang ghi ảnh vào clipboard.
    const folder = await mkdtemp(join(tmpdir(), 'android-note-'))
    const file = join(folder, 'ghi-chu.png')
    try {
      await writeFile(file, data, { mode: 0o600 })
      if (await copyImage(host, file)) return {}
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
    const path = await onDesktop(`Android ghi chú ${stamp()}.png`)
    await writeFile(path, data)
    return { path }
  },
}

const server = createServer(async (request, response) => {
  const json = (status, body) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)) }
  try {
    const { port } = server.address()
    const url = new URL(request.url, `http://127.0.0.1:${port}`)
    // Kiểm Host để trang web lạ không trỏ tên miền của nó về máy này.
    if (request.headers.host !== `127.0.0.1:${port}` || url.searchParams.get('k') !== token) return json(403, { error: 'Sai khoá.' })
    lastSeen = Date.now()
    if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: blob:; frame-ancestors 'none'",
      })
      return response.end(await readFile(join(here, 'index.html')))
    }
    if (request.method === 'GET' && url.pathname === '/stream') return await stream(request, response, url.searchParams.get('serial'))
    const name = url.pathname.slice(1)
    if (request.method !== 'POST' || !Object.hasOwn(actions, name)) return json(404, { error: 'Không có.' })
    const chunks = []
    let length = 0
    for await (const c of request) { length += c.length; if (length > 32 << 20) throw new Error('Quá lớn.'); chunks.push(c) }
    json(200, await actions[name](JSON.parse(Buffer.concat(chunks).toString() || '{}')))
  } catch (error) {
    if (response.headersSent) response.end()
    else json(500, { error: String(error.message).slice(0, 300) })
  }
})
server.listen(0, '127.0.0.1', async () => {
  const info = { url: `http://127.0.0.1:${server.address().port}/?k=${token}`, pid: process.pid }
  if (infoFile) await writeFile(infoFile, JSON.stringify(info), { mode: 0o600 })
  else console.log(info.url)
})
// Không ai xem trong 10 phút thì tự tắt.
setInterval(() => { if (!viewers && !recordings.size && !setup.isBusy() && Date.now() - lastSeen > 600000) stop() }, 30000)
async function stop() {
  for (const s of shells.values()) { s.keys.close(); s.child.kill() }
  if (infoFile) await unlink(infoFile).catch(() => {})
  process.exit(0)
}
process.on('SIGTERM', stop)
