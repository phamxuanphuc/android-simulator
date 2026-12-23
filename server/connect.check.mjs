import test from 'node:test'
import assert from 'node:assert/strict'
import { address, createConnector, isWireless, parseServices } from './connect.mjs'

const LIST = 'List of discovered mdns services\nadb-AB12-xyz\t_adb-tls-connect._tcp\t192.168.1.9:40001\nadb-AB12-xyz\t_adb-tls-pairing._tcp\t192.168.1.9:37000\nadb-TV\t_adb._tcp.\t192.168.1.7:5555\n'
const phone = { serial: 'adb-AB12-xyz._adb-tls-connect._tcp', state: 'device' }
function fake({ answers = {}, list = [] }) {
  const ran = []
  const adb = async (...args) => { ran.push(args.join(' ')); const a = answers[args[0]]; if (a instanceof Error) throw a; return a ?? '' }
  return { ran, list, connector: createConnector({ adb, devices: async () => list, waitMs: 1 }) }
}
test('địa chỉ: thêm cổng mặc định, từ chối chuỗi lạ', () => {
  assert.equal(address(' 192.168.1.20 '), '192.168.1.20:5555')
  assert.equal(address('10.0.0.2:37123'), '10.0.0.2:37123')
  for (const bad of ['', '-s x', '1.2.3', '1.2.3.999', '1.2.3.4:0', '1.2.3.4:99999', '1.2.3.4; reboot', 'host:5555']) assert.throws(() => address(bad), /dạng/)
})
test('đọc danh sách máy cùng mạng và bỏ máy đã nối', async () => {
  assert.deepEqual(parseServices(LIST).map(s => s.type), ['connect', 'pair', 'connect'])
  const { connector } = fake({ answers: { mdns: LIST }, list: [phone, { serial: 'emulator-5554', state: 'device', isEmulator: true }] })
  const r = await connector.nearby()
  assert.deepEqual(r.devices, [phone]); assert.deepEqual(r.found.map(s => s.address), ['192.168.1.9:37000', '192.168.1.7:5555'])
})
test('adb thoát 0 nhưng báo thất bại thì vẫn là lỗi', async () => {
  await assert.rejects(fake({ answers: { connect: "failed to connect to '1.2.3.4:5555': Connection refused" } }).connector.connect('1.2.3.4'), /Không kết nối/)
  await assert.rejects(fake({ answers: { connect: 'failed to authenticate to 1.2.3.4:5555' } }).connector.connect('1.2.3.4'), /Cho phép/)
  assert.deepEqual(await fake({ answers: { connect: 'already connected to 1.2.3.4:5555' } }).connector.connect('1.2.3.4'), { serial: '1.2.3.4:5555' })
})
test('ghép nối: adb tự nối, hoặc nối theo cổng dò được', async () => {
  const pair = 'Successfully paired to 192.168.1.9:37000 [guid=adb-AB12-xyz]'
  assert.deepEqual(await fake({ answers: { pair }, list: [phone] }).connector.pair('192.168.1.9:37000', '012345'), { serial: phone.serial })
  const late = fake({ answers: { pair, mdns: LIST, connect: 'connected to 192.168.1.9:40001' } })
  assert.deepEqual(await late.connector.pair('192.168.1.9:37000', '012345'), { serial: '192.168.1.9:40001' })
  assert.ok(late.ran.includes('pair 192.168.1.9:37000 012345'), 'giữ số 0 đầu mã')
})
test('sai mã thì báo lỗi, mã lạ không tới adb', async () => {
  await assert.rejects(fake({ answers: { pair: new Error('Failed: Wrong password') } }).connector.pair('1.2.3.4:1', '111111'), /không thành công/)
  const f = fake({}); await assert.rejects(f.connector.pair('1.2.3.4:1', '12 34'), /6 chữ số/); assert.equal(f.ran.length, 0)
})
test('chỉ ngắt máy nối qua Wi-Fi', async () => {
  assert.ok(isWireless(phone.serial)); assert.ok(!isWireless('R58N12'))
  const f = fake({ list: [phone, { serial: 'R58N12', state: 'device' }] })
  await assert.rejects(f.connector.disconnect('R58N12'), /Wi-Fi/)
  await f.connector.disconnect(phone.serial); assert.deepEqual(f.ran, [`disconnect ${phone.serial}`])
})
