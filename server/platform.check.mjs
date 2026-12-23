import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { describeHost, unpacker } from './platform.mjs'

const has = (...files) => f => files.includes(f)
test('Mac: thư mục chuẩn, chip Apple dù Node chạy bản Intel', () => {
  const h = describeHost({ platform: 'darwin', arch: 'x64', cpu: 'Apple M3', home: '/Users/a', env: {}, exists: has() })
  assert.equal(h.adb(), '/Users/a/Library/Android/sdk/platform-tools/adb'); assert.equal(h.abi, 'arm64-v8a'); assert.equal(h.avdHome, '/Users/a/.android/avd')
  assert.equal(unpacker(h).file, '/usr/bin/ditto')
})
test('Windows: AppData, đuôi .exe, dấu gạch ngược', () => {
  const h = describeHost({ platform: 'win32', arch: 'x64', home: 'C:\\Users\\Lê An', env: { LOCALAPPDATA: 'C:\\Users\\Lê An\\AppData\\Local', Path: 'C:\\tools;D:\\x' }, exists: has('D:\\x\\adb.exe') })
  assert.equal(h.emulator, 'C:\\Users\\Lê An\\AppData\\Local\\Android\\Sdk\\emulator\\emulator.exe')
  assert.equal(h.adb(), 'D:\\x\\adb.exe', 'chưa có trong SDK thì dùng adb trên PATH'); assert.equal(h.avdHome, 'C:\\Users\\Lê An\\.android\\avd'); assert.equal(h.abi, 'x86_64')
  assert.deepEqual(unpacker(h, { SystemRoot: 'C:\\Windows' }).args('a.zip', 'b'), ['-xf', 'a.zip', '-C', 'b'])
  assert.equal(unpacker(h, { SystemRoot: 'C:\\Windows' }).file, 'C:\\Windows\\System32\\tar.exe')
})
test('Linux: ~/Android/Sdk, và báo khi thiếu unzip', () => {
  const make = (...files) => describeHost({ platform: 'linux', arch: 'x64', home: '/home/a', env: { PATH: '/bin' }, exists: has(...files) })
  assert.equal(make().adb(), '/home/a/Android/Sdk/platform-tools/adb'); assert.equal(unpacker(make()), null)
  assert.equal(unpacker(make('/usr/bin/unzip')).file, '/usr/bin/unzip')
  assert.equal(make('/usr/bin/adb', '/home/a/Android/Sdk/platform-tools/adb').adb(), '/home/a/Android/Sdk/platform-tools/adb', 'SDK được ưu tiên')
})
test('chip ARM: Windows chỉ có adb, Linux không có gì từ Google', () => {
  const w = describeHost({ platform: 'win32', arch: 'arm64', home: 'C:\\', env: {}, exists: has() }), l = describeHost({ platform: 'linux', arch: 'arm64', home: '/', env: {}, exists: has() })
  assert.deepEqual([w.hasTools, w.hasEmulator, l.hasTools, l.hasEmulator], [true, false, false, false])
})
test('biến môi trường của người dùng được tôn trọng', () => {
  const h = describeHost({ platform: 'linux', arch: 'x64', home: '/home/a', env: { ANDROID_HOME: '/opt/sdk', ANDROID_AVD_HOME: '/data/avd' }, exists: has() })
  assert.equal(h.sdk, '/opt/sdk'); assert.equal(h.avdHome, '/data/avd')
})
test('công cụ giải nén của máy đang chạy có thật', () => assert.ok(existsSync(unpacker(describeHost()).file)))
