// Khởi động máy chủ chạy nền rồi thoát ngay. Không dùng shell để chạy giống nhau trên mọi hệ.
import { spawn } from 'node:child_process'
import { openSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const [infoFile] = process.argv.slice(2)
if (Number(process.versions.node.split('.')[0]) < 20) {
  console.error(`Cần Node.js 20 trở lên, máy đang có ${process.versions.node}.`)
  process.exit(5)
}
const log = openSync(`${infoFile}.log`, 'w', 0o600)
spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url)), infoFile], {
  detached: true, windowsHide: true, stdio: ['ignore', log, log],
}).unref()
