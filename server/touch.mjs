// Android đời cũ không có `input motionevent`, nên không nhận từng bước chạm.
// Với các máy đó, gom cả cử chỉ rồi gửi một lệnh chạm, nhấn giữ hoặc vuốt khi nhấc tay.
export function createTouch({ push, hasMotion, now = Date.now }) {
  let from = null
  return (type, x, y, size) => {
    if (hasMotion()) return push(`input motionevent ${{ down: 'DOWN', move: 'MOVE', up: 'UP' }[type]} ${x} ${y}`, type === 'move')
    if (type === 'down') { from = { x, y, at: now() }; return }
    if (type !== 'up' || !from) return
    const { x: x1, y: y1, at } = from, held = now() - at
    from = null
    if (Math.hypot(x - x1, y - y1) > Math.min(size.width, size.height) * 0.02) push(`input swipe ${x1} ${y1} ${x} ${y} ${Math.min(2000, Math.max(60, held))}`)
    else if (held >= 500) push(`input swipe ${x1} ${y1} ${x1} ${y1} ${Math.min(3000, held)}`)
    else push(`input tap ${x1} ${y1}`)
  }
}
