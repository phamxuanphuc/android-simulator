import test from 'node:test'
import assert from 'node:assert/strict'
import { splitter } from './h264.mjs'
const nal = (type, body) => Buffer.from([0, 0, 0, 1, type, ...body])
const sps = nal(0x67, [66, 0, 31]), pps = nal(0x68, [9]), idr = nal(0x65, [0x88, 5, 6, 7, 8]), p1 = nal(0x41, [0x9a, 1, 2]), p2 = nal(0x41, [0x9a, 3, 4])
const wait = ms => new Promise(r => setTimeout(r, ms))

test('cắt đúng từng hình dù dữ liệu tới từng byte', async () => {
  const out = []
  const s = splitter((d, k) => out.push([d.toString('hex'), k]), 15)
  for (const b of Buffer.concat([sps, pps, idr, p1, p2])) s.push(Buffer.from([b]))
  await wait(40)
  assert.deepEqual(out, [[Buffer.concat([sps, pps, idr]).toString('hex'), true], [p1.toString('hex'), false], [p2.toString('hex'), false]])
})
test('khung cuối vẫn ra khi màn hình đứng yên', async () => {
  const out = []; let broken = 0
  const s = splitter(d => out.push(d), 15, () => broken++)
  s.push(Buffer.concat([sps, pps, idr])); await wait(40)
  assert.equal(out.length, 1)
  s.push(p1); await wait(40)
  assert.equal(out.length, 2); assert.equal(broken, 0)
})
test('khung bị ngắt quãng quá lâu thì báo hỏng', async () => {
  let broken = 0
  const s = splitter(() => {}, 10, () => broken++)
  s.push(Buffer.concat([sps, pps, idr.subarray(0, 7)])); await wait(30); s.push(idr.subarray(7))
  assert.equal(broken, 1)
})
