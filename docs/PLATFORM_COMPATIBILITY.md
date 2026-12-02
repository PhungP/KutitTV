# KutitTV — Tương thích nền tảng LG webOS TV

> **CẬP NHẬT 2026-12-02 (sau spike trên TV LG 75NANO76SQA, webOS 22):** nội dung dưới đây được viết **trước** khi có số đo. Nhiều mục "Chưa biết" đã có kết quả (UPnP/SSDP, listen, CORS, định dạng FLAC 24/192, hạn mức localStorage, nền) — xem `SPIKE_RESULTS_2026-12-02.md`. Các mục còn thật sự chưa biết: USB, standby, Magic Remote, các phiên bản webOS khác.


Ngày 2026-12-02 · nguồn: tài liệu `https://webostv.developer.lge.com` (viết tắt **L**), diễn đàn LG, webosose.org (**OSE**), webosbrew.org. **Chưa có phép đo nào trên TV thật.** Cột "Kiểm chứng" là việc cần làm trên TV; mã spike (S1–S6) trong `PHASE_0_FEASIBILITY.md`.

## 1. Phiên bản, engine, Node

| webOS TV | Năm | Chromium (app) | Node (JS service) | Ghi chú JS (suy luận từ Chromium) |
|---|---|---|---|---|
| 3.x | 2016–17 | 38 | 0.12.2 | ES5 + transpile |
| 4.x | 2018–19 | 53 | 0.12.2 | không `async/await`, không object spread; service **không có ES6** |
| 5.x | 2020 | 68 | 8.12.0 | chưa có `?.`, `??` |
| 6.x | 2021 | 79 | 8.12.0 | chưa có `?.`, `??` |
| 22 | 2022 | 87 | 12.21.0 | ổn |
| 23 | 2023 | 94 | 12.22.2 | ổn |
| 24 | 2024 | 108 | 16.19.1 | ổn |
| 25 | 2025 | 120 | 16.20.2 | ổn |
| 26 | 2026 | 132 | 20.12.2 | ổn |

Nguồn: L `/develop/specifications/web-api-and-web-engine` (Chromium), L `/develop/guides/js-service-basics` (Node). Độ chắc chắn: **Cao**. Phiên bản webOS cài trên TV có thể **mới hơn năm sản xuất** (báo chí: webOS 25 lên đến TV 2022–2024) → luôn phát hiện qua `navigator.userAgent` thay vì suy từ năm. LG **không còn công bố bảng hỗ trợ API từ 4.0**.
Phiên bản tối thiểu: đề xuất tạm **webOS 6**; webOS 4/5 cần transpile và service ES5/ES2017. **Chưa có số liệu thị phần** → chủ dự án quyết định.
Kutit chạy Chromium 85 và Node 12, và đã tránh `?.`/`??` bằng test (`ui-guard`). Mã đó chạy được từ Chromium 79 trở lên về cú pháp; **chưa kiểm** các API (ví dụ `fs.promises`, `Array.flat`) trên Node 8.

## 2. Định dạng âm thanh (bảng LG, "standalone")

| Định dạng | Có trong bảng LG? | Giới hạn nêu rõ | Chưa có tài liệu | Phát được thật? |
|---|---|---|---|---|
| MP3 | Có | 32–320 kbps, 16–48 kHz, mono/stereo | — | Chưa biết (S3) |
| WAV (PCM) | Có | 8–96 kHz, mono/stereo | bit depth | Chưa biết |
| FLAC | Có | 8–96 kHz, **2 kênh** | bit depth (24-bit?), >96 kHz | Chưa biết |
| OGG Vorbis | Có | 64–320 kbps, 8–48 kHz | — | Chưa biết |
| WMA | Có ("model chọn lọc" ở 25/26) | 128–320 kbps, ≤6 kênh | — | Chưa biết |
| AAC | Chỉ trong container (mp4/mov/3gp/mkv/ts); guide `<audio>` lại liệt kê `audio/aac`, `audio/mp4`, `audio/x-m4a` | AAC Main không hỗ trợ | `.m4a` đứng riêng | Chưa biết |
| Opus | Chỉ trong `.mkv` (trang 25/26) | — | `.opus`/Ogg-Opus đứng riêng | Chưa biết |
| ALAC, AIFF, DSD/DSF/DFF | **Không xuất hiện** | — | tất cả | Chưa biết (khả năng thấp) |

Nguồn: L `/develop/specifications/video-audio-{40,50,60,220,250,260}`; L `/develop/guides/multi-sound-playback`. Bảng giống nhau ở 4.0–26 theo kiểm tra của agent. **Cao** cho nội dung bảng, **Thấp** cho việc bảng áp dụng cho `<audio>` hay trình phát native (tài liệu không nói). Không có thông tin về gapless, ReplayGain, ID3/ảnh bìa.
Phân biệt (theo yêu cầu brief): codec/container hỗ trợ = bảng trên; đường truyền = HTTP/`file://`; đường giải mã = **của TV**; đầu ra = **TV quyết định, không có API chọn/đọc** → **không được tuyên bố bit-perfect**. Việc "phát thành công" chỉ chứng minh giải mã được.
Kiểm chứng: S3.

## 3. HTML5 Audio

| Điểm | Kết luận | Nguồn | Chắc chắn |
|---|---|---|---|
| Số phần tử | Dùng **một** `<audio>` mỗi app; nhiều phần tử không phát đồng thời; hai thẻ video/audio cùng lúc không được hỗ trợ | L `/develop/guides/multi-sound-playback`; L FAQ "two video tags" | Cao |
| Crossfade | Không khả thi bằng hai phần tử | suy ra từ trên | Vừa |
| Web Audio | Có; `createMediaElementSource()` **không** hỗ trợ → không EQ/phổ qua luồng `<audio>` | cùng guide | Cao |
| Gapless | **Không có tài liệu** | — | Chưa biết (S3: nghe khoảng lặng giữa hai bài) |
| Autoplay | **Không có tài liệu** | — | Chưa biết |
| ID3/FLAC/ảnh bìa | Không có API; phải tự đọc byte bằng JS (Range) hoặc lấy từ `mediaindexer` | — | Thấp–Vừa |
| MSE/HLS | MSE có; HLS v3 (3.0) → v7 (22+); `mediaOption` cho audio-only adaptive | L `/develop/specifications/streaming-protocol-drm` | Cao |

## 4. USB và lưu trữ

| Điểm | Kết luận | Nguồn | Chắc chắn |
|---|---|---|---|
| API USB chính thức cho app bên thứ ba | **Không có**. Danh sách Luna của LG: Activity Mgr, App Mgr, Audio, BLE GATT, Camera, Connection Mgr, Database, Device Unique ID, DRM, Keymanager3, Media Database, Magic Remote, Settings, System Service, TV Device Info | L `/develop/references/luna-service-introduction` | Cao |
| Phát biểu của LG | "For security reasons, apps cannot access USB" (5/2023, 9/2025, 3/2026) | forum.webostv.developer.lge.com `/t/service-to-see-usb-storage/2820`, `/t/webos-internal-storage-and-usb/27902`, `/t/whether-the-usb-host-function-is-supported/28132` | Cao là lập trường LG; không phải đặc tả kỹ thuật |
| `com.webos.service.mediaindexer` (`getDeviceList`, `getAudioList`, `getAudioMetadata`, `requestMediaScan`) | Có trong **tài liệu OSE**, trả title/artist/album/genre/duration/thumbnail/sample_rate/bits; OSE ghi **không đảm bảo tương thích webOS TV**; ACG `mediaindexer.operation` **không có** trong danh sách ACG của LG TV | webosose.org `/docs/reference/ls2-api/com-webos-service-mediaindexer`; L `/develop/guides/acg-guide` | Cao (tồn tại ở OSE) / **Thấp** (gọi được từ app TV) |
| `com.webos.service.pdm` (`getAttachedStorageDeviceList` subscribe) | Như trên, ACG `physicaldevice.query` | webosose.org `/docs/reference/ls2-api/com-webos-service-pdm` | Thấp |
| `attachedstoragemanager` | Không tìm thấy ở đâu | — | Thấp (có thể không tồn tại với tên đó) |
| Đường mount | `/tmp/usb/sda/sda1` (cộng đồng, ngữ cảnh root) | webosbrew.org `/develop/guides/filesystem/` | Vừa (cho ngữ cảnh root), không nói app đọc được |
| `file://` USB trong `<audio>`/`fetch`/Node `fs` | **Không có bằng chứng cả hai chiều**; file:// module script bị chặn với app cài | forum `/t/module-script-loads-blocked-under-file-origin-…/28351` | Chưa biết (S1) |
| Phát hiện cắm/rút | OSE: `pdm`/`mediaindexer` subscribe; subscribe `getAudioList` **không báo xóa**. Không có tài liệu TV | trang OSE trên | Thấp |
| Bus riêng/công khai | App không phải hệ thống chỉ gọi được endpoint công khai; vai trò ở `/var/luna-service2` (store), `/var/luna-service2-dev` (Dev Mode) | webosbrew.org `/pages/luna-service-bus.html` | Vừa → nhiều khả năng `mediaindexer`/`pdm` ở bus riêng |

Lưu trữ dữ liệu app:
- `localStorage`: tối thiểu 5 MB; từ webOS 3.5 giới hạn **16 MB**; mất khi app cập nhật/gỡ (packaged) hoặc factory reset (README mẫu `webOS-TV-app-samples/WebStorage`). Độ bền sau rút điện: không nêu. **Vừa**. (S5)
- IndexedDB: không có quota chính thức. **Chưa biết** (S5).
- DB8 `luna://com.palm.db` / Media DB `luna://com.webos.mediadb`: có cho app bên thứ ba (ACG `database.operation`, `mediadatabase.operation`), truy vấn tối đa 500/lần, lỗi quota -3962/-3961, tổng ~10 MB dùng chung (L `/develop/guides/db8-faq`). **Cao** là tồn tại; số quota **Vừa**.
- JS service: nên ghi vào `/media/internal` (L `js-service-usage`); đường ghi bền vững trên TV store **chưa xác nhận**.

So sánh Kutit: chỉ mục lên đến ~30.000 bài trong IndexedDB (đo trên Mac, chưa đo trên TV); với 16 MB localStorage, cap cũ ~4,5 MB không còn đúng.

## 5. Mạng và UPnP

| Điểm | Kết luận | Nguồn | Chắc chắn |
|---|---|---|---|
| API SSDP/UPnP/DLNA cho app bên thứ ba | **Không có** | L `luna-service-introduction` | Cao |
| UDP trong web app | Không có API; Chromium không có raw UDP | suy luận | Vừa |
| CORS | webOS tuân CORS. SOAP POST + `SOAPAction` gây preflight; đa số DLNA server không trả OPTIONS/`Access-Control-Allow-Origin` | L FAQ `how-to-solve-the-problem-if-cors-occurs` | Cao (nguyên tắc) |
| Cờ `allowCrossDomain` | Chỉ trong một gist (webOS 3.8); **không** có trong tham chiếu appinfo; có thể store từ chối | gist Informatic | Thấp |
| Mixed content LAN `http://` từ app đóng gói | Không có tài liệu; có báo cáo chạy ở simulator nhưng bị chặn trên TV thật | forum `/t/err-blocked-by-response-error-on-webos-22-tv/4722` | Vừa |
| JS service: `dgram`, `net`, `http.createServer` | **Không có tài liệu** (chỉ nói "module lõi theo phiên bản Node"; module native không dùng được) | L `js-service-basics` | **Chưa biết** (S2) |
| Vòng đời JS service | "không chạy liên tục", không nên chạy hàng phút, chạy trong "jail"; không có timeout số | L `js-service-usage` | Vừa |
| Khai báo service | `package.json` + `services.json`; tên service phải bắt đầu bằng app id; `ares-package APP SERVICE` ra một IPK | L `js-service-usage`, `services-json` | Cao |
| IP của TV | `luna://com.webos.service.connectionmanager/getStatus` → `ipAddress`; có báo cáo một số firmware không trả IP | L `/develop/references/connection-manager`; forum `/t/how-to-get-ip-address-…/8614` | Vừa |

## 6. Vòng đời, âm thanh hệ thống

| Điểm | Kết luận | Nguồn | Chắc chắn |
|---|---|---|---|
| Trạng thái | Not Launched / Launched / Suspended; `webOSLaunch`, `webOSRelaunch`, `visibilitychange` | L `/develop/getting-started/app-lifecycle` | Cao |
| Kill khi thiếu RAM | Có thể; "no API is provided to prevent this" | forum `/t/hosted-web-application-is-getting-killed-in-background/3958` | Cao (nhân viên LG) |
| `keepAlive` | Chỉ có ở webOS OSE; **không** dùng cho TV | webosose.org | Vừa |
| Nhạc nền / standby / Quick Start+ | **Không có tài liệu**; guide khuyên pause khi suspend | L `multi-sound-playback`, `app-lifecycle-management` | Chưa biết (S4) |
| Volume/mute | `luna://com.webos.audio`: `setMuted`, `volumeUp`, `volumeDown`; **không có getVolume/getMute/subscribe**; ACG `audio.operation` | L `/develop/references/audio` | Cao |
| Chọn đầu ra (loa/optical/ARC/BT) | Không có tài liệu chính thức; `soundOutput` qua settings được cộng đồng nhắc | forum `/t/webostvjs-getsystemsettings-soundoutput-failed/27267` | Thấp |
| Audio focus | Không có tài liệu | — | Chưa biết |

## 7. Giao diện, remote

- Độ phân giải đồ họa web app: 1920×1080 (FHD model: 1280×720); **"4K UI không hỗ trợ"**; không auto-scale; đặt `resolution` trong `appinfo.json`. Brief nêu 3840×2160: với web app chỉ có thể kết xuất 1920×1080 và TV tự upscale (L `/develop/specifications/app-resolution`, **Cao**). Overscan/safe area: không có tài liệu → giữ lề an toàn tự đặt (Kutit dùng đáy ≤ 1024/1080).
- Checklist LG: nút ≥ 75×75 px, chữ ≥ 20 px (1080p), mọi phần tử chọn được bằng 4 phím + OK + Back và con trỏ; Back ở trang đầu (webOS 23–25) phải về Home (L `/distribute/app-self-checklist`, **Cao**).
- Phím: ←↑→↓ = 37/38/39/40, OK = 13, Back = 461; Play/Pause/Stop/FF/RW = 415/19/413/417/412 **chỉ trên remote thường, không có trên Magic Remote**; Channel ± không dành cho app; không có tài liệu đăng ký phím media; `key` có thể là "Unidentified" → dùng `keyCode` (L `/develop/guides/magic-remote`, **Cao**/**Vừa**). Volume do hệ thống xử lý, app không bắt được.
- Con trỏ ↔ 5-way: sự kiện `cursorStateChange` (L `/develop/guides/system-ui-visibility`). Không có spatial navigation sẵn → tự viết (Kutit có focus manager D-pad để tham khảo logic, không dùng lại DOM/CSS trực tiếp).
- Bộ nhớ: **không có số chính thức**; diễn đàn nói dưới ~250 MB (**Thấp**). Đo bằng Web Inspector (S5).

## 8. Công cụ

- CLI: `npm i -g @webos-tools/cli` (Node 14.15.1–16.20.2 được khuyến nghị); `ares-package/-install/-launch/-inspect/-setup-device/-novacom`. Phiên bản hiện tại: chưa xác nhận (`npm view @webos-tools/cli version`). **Cao** (L `/develop/tools/cli-installation`, `cli-dev-guide`).
- Developer Mode: app trên TV, cần tài khoản LG Developer, TV và máy cùng mạng; phiên có thời hạn có nút EXTEND; hết hạn → app bị gỡ; **không thấy chứng chỉ ký** (L `/develop/getting-started/developer-mode-app`, **Cao**). Con số 50 giờ/1000 giờ chưa xác nhận từ LG.
- Simulator: webOS 6.0, 22–26 (không có 4.0/5.0); **audio khác TV thật, không hỗ trợ Luna Audio, USB/mạng không có tài liệu, báo cáo Luna service lỗi** → không đủ để chứng minh USB/mạng/service (L `/develop/tools/simulator-*`; forum `/t/simulator-cannot-call-luna-service/11711`).
- Extension VS Code đã ngừng (3/2024) → webOS Studio.
- `appinfo.json` bắt buộc: `id`, `title`, `type:"web"`, `main`, `icon` 80×80, `version`; `id` không bắt đầu `com.palm/com.webos/com.lge`; `requiredPermissions` **không** có trong tham chiếu TV. **`requiredACG`**: không hỗ trợ ≤ webOS 25, có hiệu lực từ 26, **bắt buộc từ 27** (L `/develop/guides/acg-guide`, tóm tắt qua tìm kiếm → **Vừa**, đọc lại trước Phase 1).
- webOSTV.js v1.2.13 (zip, `webOS-TV-app-samples/webOSTVJSLibrary`), hỗ trợ đầy đủ từ 4.0 (L `/develop/references/webostvjs-introduction`, **Cao**). Không có danh sách API deprecated chính thức; chỉ biết Camera deprecated từ 4.x và nên dùng `webOSSystem` thay `PalmSystem` từ 5.0.
- Test tự động: không có chỉ dẫn chính thức. Đề xuất: logic thuần chạy bằng Node (`node --test`, như Kutit); phần dùng `webOS.service`/`<audio>` chạy trên TV qua `ares-inspect`; Appium driver tồn tại (`appium-lg-webos-driver`, **Vừa**).
