import test from 'node:test'
import assert from 'node:assert/strict'
import { createTouch } from './touch.mjs'
const size = { width: 1000, height: 2000 }
function play(hasMotion, steps) {
  const sent = []; let time = 0
  const touch = createTouch({ push: command => sent.push(command), hasMotion: () => hasMotion, now: () => time })
  for (const [type, x, y, at] of steps) { time = at; touch(type, x, y, size) }
  return sent
}
test('Android mới: gửi từng bước chạm', () => assert.deepEqual(play(true, [['down', 1, 2, 0], ['move', 3, 4, 9], ['up', 5, 6, 20]]), ['input motionevent DOWN 1 2', 'input motionevent MOVE 3 4', 'input motionevent UP 5 6']))
test('Android cũ: chạm, nhấn giữ và vuốt', () => {
  assert.deepEqual(play(false, [['down', 10, 10, 0], ['move', 12, 11, 40], ['up', 12, 11, 80]]), ['input tap 10 10'])
  assert.deepEqual(play(false, [['down', 10, 10, 0], ['up', 10, 10, 900]]), ['input swipe 10 10 10 10 900'])
  assert.deepEqual(play(false, [['down', 500, 1500, 0], ['move', 500, 900, 100], ['up', 500, 400, 200]]), ['input swipe 500 1500 500 400 200'])
  assert.deepEqual(play(false, [['up', 5, 5, 0]]), [])
})
