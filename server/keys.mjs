// Phím của remote và bàn phím, tách riêng lúc nhấn và lúc thả.
// `input keyevent` nhấn rồi thả ngay, nên không giữ được phím. Android có sẵn lệnh `uinput` để tạo
// một remote ảo: giữ bao lâu thì máy nhận bấy lâu. Máy không chạy được lệnh đó thì dùng lại `input`.
export const KEYS = {
  back: 4, home: 3, recents: 187, power: 26, volume_up: 24, volume_down: 25, play_pause: 85,
  up: 19, down: 20, left: 21, right: 22, center: 23, enter: 66, backspace: 67, delete: 112, tab: 61,
}
// Mã phím của Linux, theo /system/usr/keylayout/Generic.kl. Không có `recents` vì nhiều máy chưa có mã này.
const CODES = {
  back: 158, home: 172, power: 116, volume_up: 115, volume_down: 114, play_pause: 164,
  up: 103, down: 108, left: 105, right: 106, center: 353, enter: 28, backspace: 14, delete: 111, tab: 15,
}
// Các phím mà giữ xuống nghĩa là bấm liên tiếp.
const REPEATS = new Set(['up', 'down', 'left', 'right', 'backspace', 'delete', 'volume_up', 'volume_down'])
const NAME = 'claude-android-remote'

/** Remote ảo của một thiết bị. `open` chạy một lệnh shell nhận stdin, `run` chạy một lệnh và trả chữ in ra. */
export function createRemote({ open, run, isTv }) {
  // Có đủ bốn mũi tên và phím giữa thì Android coi là có D-pad, và app trên điện thoại có thể bị dựng lại.
  const codes = Object.entries(CODES).filter(([name]) => isTv || name !== 'center')
  const own = new Map(codes)
  let child = null, state = 'off'
  const write = command => child?.stdin.write(`${JSON.stringify({ id: 1, ...command })}\n`)
  const over = from => { if (child === from) { child = null; state = state === 'ready' ? 'off' : 'failed' } }
  function start() {
    if (state !== 'off') return
    state = 'starting'
    const mine = child = open('uinput -')
    mine.stdin.on('error', () => {})
    mine.on('error', () => over(mine))
    mine.on('exit', () => over(mine))
    write({ command: 'register', name: NAME, vid: 0x1209, pid: 1, bus: 'usb', configuration: [{ type: 100, data: [1] }, { type: 101, data: [...own.values()] }] })
    // Phím gửi trước khi Android mở xong remote sẽ mất, nên chờ đến lúc máy liệt kê nó.
    run(`n=0; while [ $n -lt 20 ]; do [ "$(dumpsys input 2>/dev/null | grep -c ${NAME})" != 0 ] && echo ready && break; n=$((n+1)); sleep 0.2; done`)
      .catch(() => '')
      .then(text => { if (child === mine) { if (text.includes('ready')) state = 'ready'; else { state = 'failed'; child = null; mine.kill() } } })
  }
  return {
    start,
    can: name => state === 'ready' && own.has(name),
    send: (name, isDown) => write({ command: 'inject', events: [1, own.get(name), isDown ? 1 : 0, 0, 0, 0] }),
    // Đóng tiến trình thì remote biến mất và Android tự nhả phím còn giữ.
    close() { const last = child; child = null; state = 'off'; last?.stdin.end(); last?.kill() },
  }
}

/** Nhận nhấn và thả. `push` xếp một lệnh `input` hoặc một hàm vào cùng hàng đợi với chạm và gõ chữ. */
export function createKeys({ push, isBusy, remote, hasDuration, now = Date.now, every = setInterval, stopEvery = clearInterval }) {
  const held = new Map()
  const tap = (name, option = '') => push(`input keyevent ${option}${KEYS[name]}`)
  function press(name) {
    if (!Object.hasOwn(KEYS, name)) throw new Error('Phím không hỗ trợ.')
    if (held.has(name)) return
    remote.start()
    const key = { at: now(), isReal: remote.can(name) }
    held.set(name, key)
    if (key.isReal) push(() => remote.send(name, true))
    else if (REPEATS.has(name)) {
      tap(name)
      // Máy chậm thì bỏ bớt nhịp, để thả tay là dừng ngay.
      key.timer = every(() => { if (now() - key.at >= 400 && !isBusy()) tap(name) }, 100)
    }
  }
  function release(name) {
    const key = held.get(name)
    if (!key) return
    held.delete(name)
    if (key.isReal) return push(() => remote.send(name, false))
    if (key.timer !== undefined) return stopEvery(key.timer)
    const time = now() - key.at
    tap(name, time < 500 ? '' : hasDuration() ? `--duration ${Math.min(3000, time)} ` : '--longpress ')
  }
  const releaseAll = () => { for (const name of [...held.keys()]) release(name) }
  return { prepare: remote.start, press, release, releaseAll, close() { for (const key of held.values()) stopEvery(key.timer); held.clear(); remote.close() } }
}
