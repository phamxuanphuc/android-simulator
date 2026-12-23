// Mọi khác biệt giữa macOS, Windows và Linux nằm ở đây.
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cpus, homedir } from 'node:os'
import path from 'node:path'

const call = (file, args, options = {}) => new Promise((resolve, reject) =>
  execFile(file, args, { timeout: 15000, windowsHide: true, ...options }, (error, stdout, stderr) =>
    error ? reject(new Error(String(stderr).trim() || error.message)) : resolve(String(stdout))))

/** Đường dẫn và khả năng của máy; mọi đầu vào thay được để kiểm tra cả ba hệ trên một máy. */
export function describeHost({ platform = process.platform, arch = process.arch, env = process.env, home = homedir(), cpu = cpus()[0]?.model ?? '', exists = existsSync } = {}) {
  const isWindows = platform === 'win32', isMac = platform === 'darwin'
  const p = isWindows ? path.win32 : path.posix
  const isArm = arch === 'arm64' || (isMac && /Apple/.test(cpu))
  const standard = isMac ? p.join(home, 'Library/Android/sdk') : isWindows ? p.join(env.LOCALAPPDATA || p.join(home, 'AppData/Local'), 'Android/Sdk') : p.join(home, 'Android/Sdk')
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT || standard
  const suffix = isWindows ? '.exe' : ''
  // App mở từ Dock không có PATH của terminal, nên tìm thêm vài chỗ quen thuộc.
  const folders = [...(env.PATH ?? env.Path ?? '').split(p.delimiter), ...(isWindows ? [] : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'])].filter(Boolean)
  const find = name => folders.map(f => p.join(f, name + suffix)).find(exists)
  return {
    os: isMac ? 'macosx' : isWindows ? 'windows' : 'linux',
    arch: isArm ? 'aarch64' : 'x64',
    abi: isArm ? 'arm64-v8a' : 'x86_64',
    cpu: isArm ? 'arm64' : 'x86_64',
    // Google chỉ phát hành trình giả lập cho Mac, và cho Windows, Linux chạy chip x64.
    hasEmulator: isMac || !isArm,
    hasTools: isMac || isWindows || !isArm,
    sdk, suffix, sep: p.sep, find,
    avdHome: env.ANDROID_AVD_HOME || p.join(env.ANDROID_USER_HOME || p.join(home, '.android'), 'avd'),
    // Cài xong giữa chừng thì phải thấy ngay, nên tìm lại mỗi lần gọi.
    adb: () => { const own = p.join(sdk, 'platform-tools', `adb${suffix}`); return exists(own) ? own : find('adb') ?? own },
    emulator: p.join(sdk, 'emulator', `emulator${suffix}`),
  }
}

/** Lệnh giải nén giữ được quyền chạy và liên kết; null khi máy Linux chưa có. */
export function unpacker(host, env = process.env) {
  if (host.os === 'macosx') return { file: '/usr/bin/ditto', args: (zip, to) => ['-x', '-k', zip, to] }
  if (host.os === 'windows') return { file: path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32\\tar.exe'), args: (zip, to) => ['-xf', zip, '-C', to] }
  const unzip = host.find('unzip')
  return unzip ? { file: unzip, args: (zip, to) => ['-q', zip, '-d', to] } : null
}

const PNG_TO_CLIPBOARD = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$image = [System.Drawing.Image]::FromFile($env:ANDROID_SIM_NOTE)
[System.Windows.Forms.Clipboard]::SetImage($image)
$image.Dispose()`
const powershell = env => path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe')

/** Chép ảnh PNG vào clipboard. Trả false khi máy Linux không có công cụ để chép. */
export async function copyImage(host, file, env = process.env) {
  if (host.os === 'macosx') {
    await call('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'set the clipboard to (read (POSIX file (item 1 of argv)) as «class PNGf»)', '-e', 'end run', file])
    return true
  }
  if (host.os === 'windows') {
    await call(powershell(env), ['-NoProfile', '-NonInteractive', '-STA', '-Command', PNG_TO_CLIPBOARD], { env: { ...env, ANDROID_SIM_NOTE: file }, timeout: 30000 })
    return true
  }
  const wayland = env.WAYLAND_DISPLAY && host.find('wl-copy'), x11 = env.DISPLAY && host.find('xclip')
  const tool = wayland ? [wayland, ['--type', 'image/png'], true] : x11 ? [x11, ['-selection', 'clipboard', '-t', 'image/png', '-i', file], false] : null
  if (!tool) return false
  // Hai công cụ này để lại tiến trình nền giữ clipboard, nên chỉ chờ tiến trình chính.
  const { createReadStream } = await import('node:fs')
  await new Promise((resolve, reject) => {
    const child = spawn(tool[0], tool[1], { stdio: [tool[2] ? 'pipe' : 'ignore', 'ignore', 'ignore'] })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolve() : reject(new Error('Không chép được ảnh vào clipboard.')))
    if (tool[2]) { child.stdin.on('error', () => {}); createReadStream(file).pipe(child.stdin) }
  })
  return true
}

/** Thư mục Desktop thật: Windows có thể chuyển nó sang OneDrive, Linux có thể đổi tên. */
export async function desktopFolder(host, env = process.env, home = homedir()) {
  const asked = host.os === 'windows'
    ? await call(powershell(env), ['-NoProfile', '-NonInteractive', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('Desktop')"]).catch(() => '')
    : host.os === 'linux' && host.find('xdg-user-dir') ? await call(host.find('xdg-user-dir'), ['DESKTOP']).catch(() => '') : ''
  return [asked.trim(), path.join(home, 'Desktop')].find(f => f && existsSync(f)) ?? home
}

/** Báo sớm khi máy chưa bật tăng tốc ảo hoá, thay vì để trình giả lập chờ vô ích. */
export async function checkAcceleration(host) {
  if (host.os === 'macosx') return
  try { await call(host.emulator, ['-accel-check'], { timeout: 20000 }) } catch {
    throw new Error(host.os === 'windows'
      ? 'Máy chưa bật ảo hoá. Bật Virtualization trong BIOS, rồi bật Windows Hypervisor Platform ở “Turn Windows features on or off” và khởi động lại máy.'
      : 'Máy chưa dùng được KVM. Bật ảo hoá trong BIOS, chạy “sudo gpasswd -a $USER kvm”, rồi đăng nhập lại.')
  }
}
