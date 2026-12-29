# Android Simulator for Claude Code

**English** · [Tiếng Việt](README.vi.md)

See and control an Android emulator, Android TV or phone right inside the Claude desktop app, in the Browser pane beside your chat. The screen is streamed as H.264 video, so it stays smooth.

![An Android TV emulator in the viewer, with the on-screen remote beside it](docs/tv.jpg)

![An Android phone emulator in the viewer, with back, home, rotate, screenshot, recording and note buttons below](docs/phone.jpg)

The on-screen interface is in Vietnamese; this guide gives the English meaning of each button you need.

## What it does

- Live screen with touch, drag and keyboard input
- A TV remote next to the screen when the device runs Android TV
- Hold a remote button or a key, and the device sees it held for as long as you do
- Back, Home, Recents, volume, power and rotate (emulators) for phones
- Screenshots and screen recordings, saved to your Desktop. Devices that cannot encode video, such as some old emulators, are shown as a series of screenshots and cannot be recorded
- Notes: draw on the screen in six colours and copy the picture, ready to paste into the chat
- Starts your Android virtual devices without opening a separate window
- Connects real phones and TVs over USB or Wi-Fi: finds devices on your network, pairs with the 6-digit code, or takes an IP address
- No emulator yet? It installs Google's official one and creates a phone or TV for you. Android Studio and Java are not needed

### Draw a note and paste it into the chat

![A red circle and a yellow arrow drawn over the app's Start button, with the pen colours in the toolbar](docs/notes.jpg)

### Connect a phone or TV

![The connection dialog: one device waiting for its pairing code, a phone on USB and a TV on Wi-Fi](docs/connect.jpg)

### No emulator yet? Install one

![The install dialog, listing each package with its size before anything is downloaded](docs/install.jpg)

## Requirements

- macOS, Windows 10 or newer, or Linux, with the Claude desktop app. Windows and Linux support is new and still in beta
- Node.js 20 or newer on your `PATH`
- For the emulator: 6 to 9 GB of free disk space. An Android SDK you already have is used, found through `ANDROID_HOME`, `ANDROID_SDK_ROOT` or Android Studio's usual folder

| System | For the emulator | Also useful |
|---|---|---|
| macOS | Apple or Intel chip | |
| Windows | x64 chip, with virtualization and Windows Hypervisor Platform turned on | A phone on USB may need its maker's USB driver |
| Linux | x64 chip, KVM you have access to, and `unzip` | `wl-copy` (Wayland) or `xclip` (X11) to copy notes; udev rules for phones on USB |

Google makes no emulator for Windows or Linux on ARM; real devices still work there if you have `adb`.

For a real phone or TV, turn on USB or wireless debugging in its developer options.

## Copy a prompt

Paste one of these into Claude Code.

**Install**

```text
Install the Claude Code plugin "android-simulator" from the GitHub marketplace phamxuanphuc/android-simulator for me.
1. Check that Node.js 20 or newer is installed. If it is not, tell me how to install it and stop.
2. Run: claude plugin marketplace add phamxuanphuc/android-simulator
3. Run: claude plugin install android-simulator@android-simulator
4. If the claude command is not available, show me how to add it in the app instead: + next to the prompt box, Plugins, Add marketplace.
5. When it is done, remind me to open a new session and type /android-sim.
```

**Use** (in a new session)

```text
Open the Android simulator in the Browser pane.
```

```text
Build my app, install it on the running emulator, open it and check the first screen.
```

```text
Walk through my TV app using only the remote keys and tell me where the focus gets lost.
```

Paste a note's picture into the chat, then add:

```text
Fix what I marked in this picture.
```

## Install

At the prompt of a terminal session:

```
/plugin install android-simulator --marketplace phamxuanphuc/android-simulator
```

From a shell:

```bash
claude plugin install android-simulator --marketplace phamxuanphuc/android-simulator
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `phamxuanphuc/android-simulator`, then Add plugin.

## Use

Type `/android-sim` and open the address it prints, or ask Claude to open the Android simulator.

A running emulator is opened by itself. A real phone is opened only after you pick it from the device menu.

### Connecting a real device

Choose "Kết nối máy thật" (connect a real device) in the device menu.

- **USB:** turn on USB debugging, plug in the cable and accept the prompt on the device.
- **Wi-Fi, Android 11 or newer:** turn on wireless debugging and choose to pair with a code. The device appears in the list; type its 6-digit code.
- **Android TV, or a device that is not listed:** type its address, such as `192.168.1.20`. Port 5555 is used when you leave it out.

Without `adb`, the page offers to install Google's platform tools (17 MB). Only use wireless debugging on a network you trust.

### Installing the emulator

With no virtual device, the page offers to install one; the device menu always has "Tạo máy ảo mới" (create a new virtual device). Before anything is downloaded you see each package, its size, the folder it goes to and Google's licence terms, and nothing starts until you press "Đồng ý và cài" (agree and install). A phone needs up to 2.3 GB of downloads, a TV up to 1.4 GB; packages you already have are skipped and never overwritten. An interrupted download continues where it stopped.

## Privacy and security

- The viewer is a small web server on your own computer. It listens on `127.0.0.1` only, and every request needs a random key that changes each time the server starts.
- The plugin collects no data. The only outside address it contacts is Google's Android repository, `dl.google.com`, when you open the install dialog or install an emulator.
- It runs `adb` and `emulator` from your Android SDK. Anyone who has the viewer's full address on your computer can control the selected device, so do not share it.
- The server stops by itself after 10 minutes with nobody watching.

### Everything it runs

- `node server/launch.mjs`, which starts `server/server.mjs` in the background, when you type `/android-sim` or Claude calls the plugin's `open` tool. Its address and log are kept in the plugin's own data folder.
- `adb` on the device you are viewing: `screenrecord` for the live picture and recordings, `screencap` for screenshots and for the live picture on devices that cannot encode video, `input` for touch and text, `uinput` for keys, so they can be held (it adds a virtual remote to the device while the viewer runs, and `dumpsys input` tells when it is ready; devices that cannot run it get `input` instead), `getprop`, `pm list features`, `input` without arguments and `dumpsys window displays` to learn its version, type, touch support and screen size, `pull` and `rm` for its own recording file, and `emu` to name or rotate an emulator; rotating also turns on auto-rotate in that emulator with `settings`. `adb mdns services` finds devices on your network while the connection dialog is open, and `adb pair`, `adb connect` and `adb disconnect` run when you press their buttons. `adb devices` lists what is connected, and connected devices are asked their version and type for the device menu.
- `emulator -list-avds`, and `emulator -avd <name> -no-window` when you press Start; on Windows and Linux `emulator -accel-check` runs first.
- To put a note's picture on the clipboard: `osascript` on macOS, PowerShell on Windows, `wl-copy` or `xclip` on Linux. The temporary file is deleted right after. Without a clipboard tool on Linux, the picture is saved to your Desktop.
- To find your Desktop folder: PowerShell on Windows, `xdg-user-dir` on Linux.
- For an emulator install only: the packages are downloaded from `dl.google.com` over HTTPS, checked against the SHA-1 in Google's package list, unpacked with the system's `ditto` (macOS), `tar` (Windows) or `unzip` (Linux) into your Android SDK folder, and a virtual device is written to `.android/avd` in your home folder.

The plugin has no package dependencies.

## Tests

```bash
claude plugin test .
node --test server/*.check.mjs
```
