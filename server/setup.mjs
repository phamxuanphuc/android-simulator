// Cài trình giả lập từ kho chính thức của Google rồi tạo máy ảo.
// Chỉ tải sau khi người dùng đọc điều khoản và bấm đồng ý; không ghi đè thứ đã có.
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { unpacker } from './platform.mjs'

const GOOGLE = 'https://dl.google.com/android/repository/'
const KINDS = {
  phone: { api: 36, tag: 'google_apis', display: 'Google APIs', avd: 'Phone_API_36', name: 'Android 16 cho điện thoại', width: 1080, height: 2400, density: 420 },
  adb: { isToolOnly: true },
  tv: { api: 36, isTv: true, tag: 'android-tv', display: 'Android TV', avd: 'TV_API_36', name: 'Android 16 cho TV', width: 1920, height: 1080, density: 320 },
}
const unescape = text => text.replace(/&(lt|gt|quot|apos|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[n])

/** Lấy bản ổn định của một gói trong danh mục của Google. */
export function findPackage(xml, path, { os, arch }) {
  for (const [, id, body] of xml.matchAll(/<remotePackage path="([^"]+)"[^>]*>(.*?)<\/remotePackage>/gs)) {
    if (id !== path || !body.includes('ref="channel-0"')) continue
    for (const [, archive] of body.matchAll(/<archive>(.*?)<\/archive>/gs)) {
      const get = tag => new RegExp(`<${tag}[^>]*>([^<]+)<`).exec(archive)?.[1].trim()
      if ((get('host-os') ?? os) !== os || (get('host-arch') ?? arch) !== arch) continue
      const found = { size: Number(get('size')), sha1: get('checksum'), url: get('url') }
      if (!found.size || !/^[0-9a-f]{40}$/.test(found.sha1 ?? '') || !/^[\w.-]+\.zip$/.test(found.url ?? '')) continue
      const license = /<uses-license ref="([^"]+)"/.exec(body)?.[1]
      const text = license && new RegExp(`<license id="${license}"[^>]*>(.*?)</license>`, 's').exec(xml)?.[1]
      if (!text) continue
      return { ...found, license, licenseText: unescape(text).trim() }
    }
  }
  throw new Error('Google không còn cung cấp gói cần thiết.')
}

export function createSetup({ sdk, avdHome, base = GOOGLE, host, retryMs = 2000, kinds = KINDS }) {
  let job = null
  let control = null

  const parts = kind => {
    const tools = { name: 'Công cụ kết nối (adb)', path: 'platform-tools', dir: 'platform-tools', proof: `adb${host.suffix}`, list: '' }
    if (kind.isToolOnly) return [tools]
    const image = `system-images/android-${kind.api}/${kind.tag}/${host.abi}`
    return [
      tools,
      { name: 'Trình giả lập', path: 'emulator', dir: 'emulator', proof: `emulator${host.suffix}`, list: '' },
      { name: kind.name, path: image.replaceAll('/', ';'), dir: image, proof: 'system.img', list: `sys-img/${kind.list ?? kind.tag}/` },
    ]
  }
  const kindOf = id => { if (!Object.hasOwn(kinds, id)) throw new Error('Không có loại máy này.'); return kinds[id] }

  async function plan(id) {
    const kind = kindOf(id)
    if (!(kind.isToolOnly ? host.hasTools : host.hasEmulator)) throw new Error('Google không phát hành trình giả lập cho loại chip của máy này. Bạn vẫn dùng được máy thật nếu đã có adb.')
    const missing = []
    const lists = new Map()
    for (const part of parts(kind)) {
      if (existsSync(join(sdk, part.dir, part.proof))) continue
      if (existsSync(join(sdk, part.dir))) throw new Error(`Thư mục ${join(sdk, part.dir)} đã có nhưng thiếu tệp. Hãy kiểm tra nó trước khi cài.`)
      if (!lists.has(part.list)) {
        const file = part.list ? 'sys-img2-3.xml' : 'repository2-3.xml'
        const r = await fetch(base + part.list + file, { signal: AbortSignal.timeout(20000) }).catch(() => null)
        if (!r?.ok) throw new Error('Không tải được danh mục của Google. Hãy kiểm tra mạng.')
        lists.set(part.list, await r.text())
      }
      missing.push({ ...part, ...findPackage(lists.get(part.list), part.path, host) })
    }
    if (missing.length && !unpacker(host)) throw new Error('Máy chưa có unzip. Hãy cài nó (Ubuntu, Debian: sudo apt install unzip) rồi thử lại.')
    let at = sdk
    while (!existsSync(at)) at = dirname(at)
    const { bavail, bsize } = await statfs(at)
    const total = missing.reduce((sum, p) => sum + p.size, 0)
    return { missing, total, free: bavail * bsize, need: total * 3 + (kind.isToolOnly ? 0 : 2e9) }
  }

  async function download(part, file, signal) {
    for (let attempt = 0; ; attempt++) {
      let have = existsSync(file) ? (await stat(file)).size : 0
      if (have > part.size) { await rm(file); have = 0 }
      job.done = have
      if (have === part.size) break
      try {
        const r = await fetch(base + part.list + part.url, { signal, headers: have ? { range: `bytes=${have}-` } : {} })
        if (!r.ok) throw new Error(`Google trả lời ${r.status}.`)
        // Máy chủ bỏ qua yêu cầu tải tiếp thì tải lại từ đầu.
        const isResumed = r.status === 206
        if (!isResumed) job.done = 0
        const count = new Transform({ transform(chunk, _, next) { if (job) job.done += chunk.length; next(null, chunk) } })
        await pipeline(Readable.fromWeb(r.body), count, createWriteStream(file, { flags: isResumed ? 'a' : 'w' }), { signal })
        if ((await stat(file)).size >= part.size) break
        throw new Error('Kết nối bị ngắt.')
      } catch (error) {
        if (signal.aborted) throw error
        if (attempt >= 5) throw new Error('Mạng bị gián đoạn. Bấm thử lại để tải tiếp phần còn thiếu.')
        await new Promise(r => setTimeout(r, retryMs))
      }
    }
    job.phase = 'check'
    const hash = createHash('sha1')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    if (hash.digest('hex') !== part.sha1) { await rm(file, { force: true }); throw new Error('Tệp tải về bị hỏng và đã được xoá. Hãy thử lại.') }
  }

  async function unpack(part, file, signal) {
    const temp = await mkdtemp(join(sdk, '.android-sim-unpack-'))
    try {
      const tool = unpacker(host)
      await new Promise((resolve, reject) => execFile(tool.file, tool.args(file, temp), { signal, windowsHide: true, maxBuffer: 64 << 20 }, (error, _, stderr) =>
        error ? reject(new Error(stderr.trim() || error.message)) : resolve()))
      const top = join(temp, basename(part.dir))
      if (!existsSync(join(top, part.proof))) throw new Error('Gói của Google có cấu trúc lạ.')
      const target = join(sdk, part.dir)
      if (existsSync(target)) throw new Error(`Thư mục ${target} vừa được tạo bởi chương trình khác.`)
      await mkdir(dirname(target), { recursive: true })
      // Trình diệt virus trên Windows có thể giữ tệp vừa giải nén trong chốc lát.
      for (let i = 0; ; i++) {
        try { await rename(top, target); break } catch (error) {
          if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error
          await new Promise(r => setTimeout(r, 500))
        }
      }
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
    await rm(file, { force: true })
  }

  async function createAvd(kind) {
    await mkdir(avdHome, { recursive: true })
    const taken = new Set((await readdir(avdHome)).map(n => n.toLowerCase()))
    let name = kind.avd
    for (let i = 2; taken.has(`${name}.avd`.toLowerCase()) || taken.has(`${name}.ini`.toLowerCase()); i++) name = `${kind.avd}_${i}`
    const dir = join(avdHome, `${name}.avd`)
    const isTv = !!kind.isTv
    const ini = pairs => Object.entries(pairs).map(([k, v]) => `${k}=${v}\n`).join('')
    await mkdir(dir)
    await writeFile(join(dir, 'config.ini'), ini({
      'avd.ini.encoding': 'UTF-8', AvdId: name, 'avd.ini.displayname': name.replaceAll('_', ' '), 'PlayStore.enabled': 'no',
      'abi.type': host.abi, 'hw.cpu.arch': host.cpu, 'hw.cpu.ncore': 4, 'hw.ramSize': 2048, 'vm.heapSize': '256M',
      'disk.dataPartition.size': '6G', 'image.sysdir.1': ['system-images', `android-${kind.api}`, kind.tag, host.abi, ''].join(host.sep),
      'tag.id': kind.tag, 'tag.display': kind.display, 'hw.lcd.width': kind.width, 'hw.lcd.height': kind.height, 'hw.lcd.density': kind.density,
      'hw.initialOrientation': isTv ? 'landscape' : 'portrait', 'hw.gpu.enabled': 'yes', 'hw.gpu.mode': 'auto',
      'hw.keyboard': 'yes', 'hw.dPad': isTv ? 'yes' : 'no', 'hw.mainKeys': isTv ? 'yes' : 'no',
      'hw.accelerometer': isTv ? 'no' : 'yes', 'hw.audioInput': 'no', 'hw.camera.back': 'none', 'hw.camera.front': 'none',
    }))
    await writeFile(join(avdHome, `${name}.ini`), ini({ 'avd.ini.encoding': 'UTF-8', path: dir, 'path.rel': ['avd', `${name}.avd`].join(host.sep), target: `android-${kind.api}` }))
    return name
  }

  async function work(kind, missing, signal, onReady) {
    const cache = join(sdk, '.android-sim-downloads')
    try {
      for (const [i, part] of missing.entries()) {
        Object.assign(job, { phase: 'download', name: part.name, step: i + 1, done: 0, total: part.size })
        await mkdir(cache, { recursive: true })
        const file = join(cache, part.url)
        await download(part, file, signal)
        job.phase = 'unpack'
        await unpack(part, file, signal)
      }
      signal.throwIfAborted()
      if (!kind.isToolOnly) {
        job.phase = 'create'
        job.avd = await createAvd(kind)
        // Máy ảo đã tạo xong; không khởi động được thì chỉ báo lý do, đừng tạo lại lần nữa.
        await Promise.resolve(onReady(job.avd)).catch(e => { job.warning = e.message })
      }
      await rm(cache, { recursive: true, force: true })
      job.phase = 'ready'
    } catch (error) {
      // Phần đã tải được giữ lại để lần sau tải tiếp.
      Object.assign(job, signal.aborted ? { phase: 'cancelled' } : { phase: 'failed', error: error.message })
    }
  }
  const isBusy = () => !!job && ['download', 'check', 'unpack', 'create'].includes(job.phase)

  return {
    isBusy,
    job: () => job,
    async describe(id) {
      const { missing, total, free, need } = await plan(id)
      const licenses = [...new Map(missing.map(p => [p.license, { id: p.license, text: p.licenseText }])).values()]
      return { items: missing.map(({ name, size }) => ({ name, size })), total, free, need, sdk, licenses }
    },
    async install(id, accepted, onReady) {
      if (isBusy()) throw new Error('Đang cài rồi.')
      const kind = kindOf(id)
      const { missing, free, need } = await plan(id)
      if (missing.some(p => !accepted?.includes?.(p.license))) throw new Error('Cần đồng ý điều khoản của Google trước.')
      if (missing.length && free < need) throw new Error(`Ổ đĩa cần trống khoảng ${Math.ceil(need / 1e9)} GB.`)
      if (isBusy()) throw new Error('Đang cài rồi.')
      control = new AbortController()
      job = { id: Date.now(), kind: id, phase: 'download', name: '', step: 0, steps: missing.length, done: 0, total: 0 }
      work(kind, missing, control.signal, onReady)
      return job
    },
    cancel() { control?.abort() },
  }
}
