import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createKeys, createRemote } from './keys.mjs'

function setup({ real = true, hasDuration = true } = {}) {
  const sent = []; let time = 0, tick = null, busy = false
  const remote = { start() {}, can: name => real && name !== 'recents', send: (name, isDown) => sent.push(`${isDown ? 'nhấn' : 'thả'} ${name}`), close: () => sent.push('đóng') }
  const keys = createKeys({
    push: job => typeof job === 'function' ? job() : sent.push(job), isBusy: () => busy, remote, hasDuration: () => hasDuration,
    now: () => time, every: f => { tick = f; return 1 }, stopEvery: () => { tick = null },
  })
  return { keys, sent, wait: ms => { for (let i = 0; i < ms / 100; i++) { time += 100; tick?.() } }, setBusy: b => { busy = b } }
}

test('giữ bao lâu thì máy nhận bấy lâu, lặp lại lệnh nhấn không tính', () => {
  const { keys, sent, wait } = setup()
  keys.press('center'); wait(900); keys.press('center')
  assert.deepEqual(sent, ['nhấn center'])
  keys.release('center'); keys.release('center')
  assert.deepEqual(sent, ['nhấn center', 'thả center'])
})
test('thả hết phím còn giữ', () => {
  const { keys, sent } = setup()
  keys.press('up'); keys.press('center'); keys.releaseAll(); keys.releaseAll()
  assert.deepEqual(sent, ['nhấn up', 'nhấn center', 'thả up', 'thả center'])
})
test('không có remote ảo: gửi khi thả tay, theo thời gian đã giữ', () => {
  const play = (options, ms) => { const { keys, sent, wait } = setup({ real: false, ...options }); keys.press('center'); wait(ms); keys.release('center'); return sent }
  assert.deepEqual(play({}, 100), ['input keyevent 23'])
  assert.deepEqual(play({}, 900), ['input keyevent --duration 900 23'])
  assert.deepEqual(play({ hasDuration: false }, 900), ['input keyevent --longpress 23'])
})
test('không có remote ảo: giữ mũi tên thì bấm liên tiếp, dừng khi thả', () => {
  const { keys, sent, wait, setBusy } = setup({ real: false })
  keys.press('down'); assert.equal(sent.length, 1)
  wait(300); assert.equal(sent.length, 1)
  wait(300); assert.equal(sent.length, 4)
  setBusy(true); wait(300); assert.equal(sent.length, 4)
  setBusy(false); keys.release('down'); wait(300)
  assert.deepEqual(sent, Array(4).fill('input keyevent 20'))
})
test('phím lạ bị từ chối', () => assert.throws(() => setup().keys.press('constructor')))

function fakeRemote(isTv, answer) {
  const lines = [], child = Object.assign(new EventEmitter(), { isKilled: false, kill() { this.isKilled = true } })
  child.stdin = Object.assign(new EventEmitter(), { write: line => lines.push(JSON.parse(line)), end() {} })
  let opened = 0
  return { remote: createRemote({ open: () => { opened++; return child }, run: async () => answer, isTv }), lines, child, opened: () => opened }
}
const settle = () => new Promise(r => setImmediate(r))
test('remote ảo: chỉ dùng khi máy đã nhận, mở lại sau khi rớt', async () => {
  const { remote, lines, child, opened } = fakeRemote(true, 'ready\n')
  remote.start(); remote.start(); assert.equal(opened(), 1); assert.equal(remote.can('center'), false)
  await settle(); assert.equal(remote.can('center'), true); assert.equal(remote.can('recents'), false)
  remote.send('center', true); assert.deepEqual(lines.at(-1), { id: 1, command: 'inject', events: [1, 353, 1, 0, 0, 0] })
  child.emit('exit'); assert.equal(remote.can('center'), false)
  remote.start(); assert.equal(opened(), 2)
})
test('remote ảo: điện thoại không có phím giữa, để máy không đổi cấu hình', async () => {
  const { remote, lines } = fakeRemote(false, 'ready')
  remote.start(); await settle()
  assert.equal(remote.can('center'), false); assert.equal(remote.can('enter'), true)
  assert.ok(!lines[0].configuration[1].data.includes(353))
})
test('remote ảo: máy không chạy được thì thôi, không thử mãi', async () => {
  const { remote, child, opened } = fakeRemote(true, '')
  remote.start(); await settle(); assert.ok(child.isKilled); assert.equal(remote.can('up'), false)
  remote.start(); assert.equal(opened(), 1)
})
