// Kết nối máy thật: dò máy cùng mạng, ghép nối bằng mã 6 số và kết nối qua Wi-Fi.
// `adb connect` thoát 0 cả khi thất bại, nên phải đọc nội dung nó trả về.

/** Địa chỉ người dùng gõ; thiếu cổng thì dùng 5555 như Android TV. */
export function address(text) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/.exec(String(text ?? '').trim())
  const port = Number(m?.[5] ?? 5555)
  if (!m || m.slice(1, 5).some(n => Number(n) > 255) || port < 1 || port > 65535) throw new Error('Địa chỉ cần có dạng 192.168.1.20:5555.')
  return `${m.slice(1, 5).map(Number).join('.')}:${port}`
}

export function parseServices(text) {
  const found = new Map()
  for (const line of text.split('\n')) {
    const m = /^(\S+)\s+(_adb(?:-tls-(?:connect|pairing))?\._tcp)\.?\s+(\d+(?:\.\d+){3}:\d+)\s*$/.exec(line)
    if (!m) continue
    const type = m[2].includes('pairing') ? 'pair' : 'connect'
    found.set(`${type} ${m[3]}`, { name: m[1], type, address: m[3] })
  }
  return [...found.values()]
}

export function createConnector({ adb, devices, waitMs = 500 }) {
  const services = async () => parseServices(await adb('mdns', 'services').catch(() => ''))
  // Máy nối qua mDNS mang tên dịch vụ, máy nối bằng địa chỉ mang IP:cổng.
  const isJoined = (list, s) => list.some(d => d.state === 'device' && (d.serial === s.address || d.serial.startsWith(`${s.name}.`)))

  async function connect(target) {
    const to = address(target)
    const text = await adb('connect', to).catch(e => e.message)
    if (!/^(already )?connected to /m.test(text)) {
      if (/authenticate/i.test(text)) throw new Error('Hãy bấm Cho phép trên thiết bị rồi kết nối lại.')
      throw new Error(`Không kết nối được ${to}. Kiểm tra hai máy cùng mạng và thiết bị đã ghép nối.`)
    }
    return { serial: to }
  }
  return {
    connect,
    async nearby() {
      const [list, found] = await Promise.all([devices(), services()])
      return { devices: list.filter(d => !d.isEmulator), found: found.filter(s => s.type === 'pair' || !isJoined(list, s)) }
    },
    async pair(target, code) {
      const to = address(target)
      if (!/^\d{6}$/.test(String(code ?? ''))) throw new Error('Mã ghép nối gồm 6 chữ số.')
      const text = await adb('pair', to, String(code)).catch(e => e.message)
      if (!/^Successfully paired to /m.test(text)) throw new Error('Ghép nối không thành công. Kiểm tra lại mã; mã đổi mỗi lần mở hộp trên thiết bị.')
      const guid = /guid=([\w-]+)/.exec(text)?.[1], ip = to.split(':')[0]
      // adb thường tự kết nối sau khi ghép; không thì tìm cổng kết nối của cùng máy.
      for (let i = 0; i < 16; i++) {
        const list = await devices()
        const joined = list.find(d => d.state === 'device' && ((guid && d.serial.startsWith(guid)) || d.serial.startsWith(`${ip}:`)))
        if (joined) return { serial: joined.serial }
        const open = (await services()).find(s => s.type === 'connect' && s.address.startsWith(`${ip}:`))
        if (open && i > 3) return connect(open.address)
        await new Promise(r => setTimeout(r, waitMs))
      }
      throw new Error('Đã ghép nối nhưng chưa thấy thiết bị. Nhập địa chỉ ghi ở màn hình Gỡ lỗi qua Wi-Fi để kết nối.')
    },
    async disconnect(serial) {
      const d = (await devices()).find(x => x.serial === serial)
      if (!d || !isWireless(serial)) throw new Error('Chỉ ngắt được máy nối qua Wi-Fi.')
      await adb('disconnect', serial)
      return {}
    },
  }
}
export const isWireless = serial => /^\d+(\.\d+){3}:\d+$/.test(serial) || /\._adb(-tls-connect)?\._tcp/.test(serial)
