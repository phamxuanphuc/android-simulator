// Tìm adb như máy chủ vẫn tìm, rồi chạy thử.
import { execFileSync } from 'node:child_process'
import { describeHost } from './platform.mjs'
const host = describeHost()
console.log(host.os, host.arch, host.adb())
console.log(execFileSync(host.adb(), ['version'], { encoding: 'utf8' }))
