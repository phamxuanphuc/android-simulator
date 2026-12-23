// Cắt luồng H.264 (Annex B) thành từng hình. Khung cuối được đẩy ra sau vài
// mili giây im lặng, vì màn hình đứng yên thì không có khung kế tiếp để báo hết.
// Nếu phần còn lại của khung tới sau khi đã đẩy thì gọi onBroken: khung đó hỏng.
export function splitter(emit, idleMs = 25, onBroken = () => {}) {
  let buffer = Buffer.alloc(0)
  let config = []
  let picture = []
  let isKey = false
  let timer = null
  let wasIdle = false
  const START = Buffer.from([0, 0, 1])

  const flush = () => {
    if (!picture.length) return
    emit(Buffer.concat(isKey ? [...config, ...picture] : picture), isKey)
    picture = []; isKey = false
  }
  const unit = nal => {
    const type = nal[3] & 31
    const framed = Buffer.concat([Buffer.from([0]), nal])
    if (type === 7) { flush(); config = [framed] } else if (type === 8) { flush(); config.push(framed) } else if (type === 1 || type === 5) {
      if (nal[4] & 0x80) flush()
      picture.push(framed)
      if (type === 5) isKey = true
    }
  }
  const drain = isIdle => {
    let from = buffer.indexOf(START)
    if (from < 0) return
    for (;;) {
      const next = buffer.indexOf(START, from + 3)
      if (next < 0) break
      let end = next
      while (end > from + 4 && buffer[end - 1] === 0) end--
      unit(buffer.subarray(from, end))
      from = next
    }
    buffer = buffer.subarray(from)
    if (isIdle && buffer.length > 4) { unit(Buffer.from(buffer)); buffer = Buffer.alloc(0); flush(); wasIdle = true }
  }
  return {
    push(data) {
      clearTimeout(timer)
      if (wasIdle && !(data[0] === 0 && data[1] === 0 && (data[2] === 1 || (data[2] === 0 && data[3] === 1)))) return onBroken()
      wasIdle = false
      buffer = buffer.length ? Buffer.concat([buffer, data]) : data
      drain(false)
      timer = setTimeout(() => drain(true), idleMs)
    },
    stop() { clearTimeout(timer) },
  }
}
