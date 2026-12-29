# Android Simulator cho Claude Code

[English](README.md) · **Tiếng Việt**

Xem và điều khiển máy ảo Android, Android TV hoặc điện thoại thật ngay trong app Claude trên máy tính, ở khung trình duyệt cạnh ô chat. Hình được truyền bằng video H.264 nên chạy mượt.

![Máy ảo Android TV trong trang xem, bên cạnh là remote ảo](docs/tv.jpg)

![Điện thoại Android ảo trong trang xem, bên dưới là các nút quay lại, trang chủ, xoay, chụp ảnh, quay video và ghi chú](docs/phone.jpg)

## Làm được gì

- Xem màn hình trực tiếp, chạm, kéo và gõ phím
- Có remote ảo cạnh màn hình khi thiết bị là Android TV
- Giữ nút trên remote hoặc phím trên bàn phím bao lâu thì thiết bị nhận bấy lâu
- Có nút Quay lại, Trang chủ, Đa nhiệm, âm lượng, nguồn cho điện thoại; máy ảo có thêm nút xoay
- Chụp ảnh, quay video màn hình rồi lưu ra Desktop. Máy không mã hoá được video, như một số máy ảo đời cũ, sẽ hiện hình bằng ảnh chụp liên tục và không quay được
- Vẽ ghi chú lên màn hình bằng sáu màu, chép ảnh rồi dán vào ô chat
- Bật máy ảo có sẵn mà không mở thêm cửa sổ
- Kết nối điện thoại, TV thật qua USB hoặc Wi-Fi: tự dò máy cùng mạng, ghép nối bằng mã 6 số hoặc nhập địa chỉ IP
- Cài trình giả lập chính thức của Google và tạo sẵn điện thoại hoặc TV ảo nếu máy chưa có. Không cần Android Studio hay Java

### Vẽ ghi chú rồi dán vào ô chat

![Vòng tròn đỏ và mũi tên vàng vẽ quanh nút Start, các màu bút nằm trên thanh công cụ](docs/notes.jpg)

### Kết nối điện thoại hoặc TV

![Hộp kết nối: một máy đang chờ mã ghép nối, một điện thoại cắm USB và một TV qua Wi-Fi](docs/connect.jpg)

### Cài trình giả lập

![Hộp cài đặt ghi rõ từng gói và dung lượng trước khi tải](docs/install.jpg)

## Cần có

- macOS, Windows 10 trở lên hoặc Linux, đã cài app Claude. Bản cho Windows và Linux còn mới, đang thử nghiệm
- Node.js 20 trở lên, chạy được bằng lệnh `node`
- Nếu dùng máy ảo: ổ đĩa trống 6 đến 9 GB. Máy đã có Android SDK thì plugin dùng luôn, tìm theo `ANDROID_HOME`, `ANDROID_SDK_ROOT` hoặc thư mục mặc định của Android Studio

| Hệ điều hành | Để chạy máy ảo | Nên có thêm |
|---|---|---|
| macOS | Chip Apple hoặc Intel | |
| Windows | Chip x64, đã bật ảo hoá và Windows Hypervisor Platform | Driver USB của hãng, một số điện thoại cần khi cắm cáp |
| Linux | Chip x64, tài khoản dùng được KVM, có `unzip` | `wl-copy` (Wayland) hoặc `xclip` (X11) để chép ảnh ghi chú; quy tắc udev khi cắm điện thoại qua USB |

Google không phát hành trình giả lập cho máy Windows và Linux chạy chip ARM. Trên các máy này, bạn vẫn dùng được thiết bị thật nếu đã có `adb`.

Muốn dùng điện thoại hoặc TV thật, hãy bật Gỡ lỗi USB hoặc Gỡ lỗi qua Wi-Fi trong Tuỳ chọn nhà phát triển trên thiết bị.

## Câu lệnh mẫu

Chép rồi dán vào Claude Code.

**Cài đặt**

```text
Cài giúp tôi plugin Claude Code "android-simulator" từ kho GitHub phamxuanphuc/android-simulator.
1. Kiểm tra máy đã có Node.js 20 trở lên chưa. Nếu chưa, chỉ tôi cách cài rồi dừng lại.
2. Chạy: claude plugin marketplace add phamxuanphuc/android-simulator
3. Chạy: claude plugin install android-simulator@android-simulator
4. Nếu không có lệnh claude, chỉ tôi cách thêm trong app: bấm + cạnh ô chat, Plugins, Add marketplace.
5. Xong thì nhắc tôi mở phiên mới và gõ /android-sim.
```

**Sử dụng** (trong phiên mới)

```text
Mở trình mô phỏng Android trong khung trình duyệt giúp tôi.
```

```text
Build app của tôi, cài lên máy ảo đang chạy, mở lên và kiểm tra màn hình đầu tiên.
```

```text
Dùng app TV của tôi chỉ bằng phím remote và cho biết chỗ nào bị mất focus.
```

Dán ảnh ghi chú vào ô chat rồi viết thêm:

```text
Sửa chỗ tôi đánh dấu trong ảnh này.
```

## Cài đặt

Trong phiên Claude Code ở terminal:

```
/plugin install android-simulator --marketplace phamxuanphuc/android-simulator
```

Từ shell:

```bash
claude plugin install android-simulator --marketplace phamxuanphuc/android-simulator
```

Trong app Claude: bấm + cạnh ô chat, chọn Plugins, Add marketplace, nhập `phamxuanphuc/android-simulator` rồi bấm Add plugin.

## Cách dùng

Gõ `/android-sim` rồi mở địa chỉ hiện ra, hoặc nhờ Claude mở trình mô phỏng Android.

Máy ảo đang chạy sẽ tự hiện hình. Điện thoại thật chỉ mở khi bạn chọn nó trong menu thiết bị.

### Kết nối máy thật

Mở menu thiết bị, chọn **Kết nối máy thật**.

- **USB:** bật Gỡ lỗi USB, cắm cáp rồi bấm Cho phép trên thiết bị.
- **Wi-Fi, Android 11 trở lên:** bật Gỡ lỗi qua Wi-Fi, chọn ghép nối bằng mã. Khi thiết bị hiện trong danh sách, nhập mã 6 số của nó.
- **Android TV hoặc máy không hiện trong danh sách:** nhập địa chỉ, ví dụ `192.168.1.20`. Không ghi cổng thì plugin dùng cổng 5555.

Nếu máy tính chưa có `adb`, trang sẽ đề nghị cài bộ công cụ của Google (17 MB). Chỉ bật gỡ lỗi qua Wi-Fi trên mạng bạn tin tưởng.

### Tạo máy ảo

Khi chưa có máy ảo, trang sẽ đề nghị cài. Muốn tạo thêm thì vào **Tạo máy ảo mới** trong menu thiết bị.

Trước khi tải, bạn xem được từng gói, dung lượng, thư mục lưu và điều khoản của Google. Plugin chỉ tải sau khi bạn bấm **Đồng ý và cài**. Điện thoại ảo cần tải tối đa 2,3 GB, TV ảo tối đa 1,4 GB. Gói đã có trên máy thì giữ nguyên, không tải lại. Nếu mạng đứt giữa chừng, lần sau plugin tải tiếp phần còn thiếu.

## Quyền riêng tư và bảo mật

- Trang xem là một máy chủ web nhỏ chạy trên máy bạn, chỉ nghe ở `127.0.0.1`. Mọi yêu cầu phải kèm một khoá ngẫu nhiên, đổi mỗi lần máy chủ khởi động.
- Plugin không thu thập dữ liệu. Địa chỉ bên ngoài duy nhất nó kết nối là kho Android của Google, `dl.google.com`, khi bạn mở hộp cài đặt hoặc cài trình giả lập.
- Plugin chạy `adb` và `emulator` trong Android SDK của bạn. Ai có địa chỉ đầy đủ của trang xem và dùng được máy tính này đều điều khiển được thiết bị đang chọn, nên đừng chia sẻ địa chỉ đó.
- Máy chủ tự tắt sau 10 phút không có người xem.

### Những gì plugin chạy

- `node server/launch.mjs` khi bạn gõ `/android-sim` hoặc Claude gọi công cụ `open` của plugin. Lệnh này bật `server/server.mjs` chạy nền. Địa chỉ và nhật ký của máy chủ nằm trong thư mục dữ liệu riêng của plugin.
- `adb` trên thiết bị đang xem:
  - `screenrecord` để truyền hình và quay video, `screencap` để chụp ảnh và để xem hình trên máy không mã hoá được video, `input` để chạm và gõ chữ
  - `uinput` để bấm và giữ phím: lệnh này thêm một remote ảo vào thiết bị trong lúc trang xem chạy, `dumpsys input` cho biết khi nào remote sẵn sàng. Máy không chạy được `uinput` thì plugin dùng `input`
  - `getprop`, `pm list features`, `input` không tham số và `dumpsys window displays` để biết phiên bản, loại máy, cách nhận chạm và cỡ màn hình
  - `pull` và `rm` với tệp video do chính plugin quay, `emu` để lấy tên hoặc xoay máy ảo; khi xoay, plugin bật luôn tự xoay trong máy ảo đó bằng `settings`
- `adb devices` để liệt kê máy đang kết nối. Plugin cũng hỏi phiên bản và loại của các máy này để hiện trong menu.
- `adb mdns services` để dò máy cùng mạng khi hộp kết nối đang mở; `adb pair`, `adb connect`, `adb disconnect` khi bạn bấm nút tương ứng.
- `emulator -list-avds`, và `emulator -avd <tên> -no-window` khi bạn bấm Khởi động. Trên Windows và Linux, plugin chạy `emulator -accel-check` trước.
- Để chép ảnh ghi chú: `osascript` trên macOS, PowerShell trên Windows, `wl-copy` hoặc `xclip` trên Linux. Tệp tạm được xoá ngay sau đó. Máy Linux không có công cụ chép thì ảnh được lưu ra Desktop.
- Để tìm thư mục Desktop: PowerShell trên Windows, `xdg-user-dir` trên Linux.
- Riêng khi cài trình giả lập: tải gói từ `dl.google.com` qua HTTPS, đối chiếu SHA-1 với danh mục của Google, giải nén vào thư mục Android SDK bằng `ditto` (macOS), `tar` (Windows) hoặc `unzip` (Linux), rồi tạo máy ảo trong `.android/avd` ở thư mục người dùng.

Plugin không phụ thuộc gói bên ngoài nào.

## Kiểm tra

```bash
claude plugin test .
node --test server/*.check.mjs
```
