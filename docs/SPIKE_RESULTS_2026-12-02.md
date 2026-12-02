# KutitTV — Kết quả spike trên TV LG thật (2026-12-02)

**Thiết bị:** LG **75NANO76SQA**, firmware `04.60.92`, otaId `HE_DTV_W22P_…` → **webOS TV 22**; UA `Chrome/87.0.4280.88`; kết nối mạng dây (`eth0` 192.168.x.63). Máy phát triển: macOS, `@webos-tools/cli` 3.2.6, Developer Mode, **chỉ một TV**.
**Phương pháp:** app thử `vn.kutit.spike` 0.0.2 (+ JS service `vn.kutit.spike.svc`) cài bằng `ares-install`, đọc kết quả qua `ares-inspect` + DevTools protocol. Mã thử nằm ở `spike/` (mã vứt đi, không phải mã sản phẩm). Kết quả thô: `spike/build/results-run1.json`, `results-run2.json`, `items.json`.
**Giới hạn quan trọng của bằng chứng:**
- "PLAYING" nghĩa là `<audio>` báo `playing` và `currentTime` tăng. **Không có ai nghe**, và **không biết** TV xuất tín hiệu gì ra loa/ARC. Không được hiểu là bit-perfect hay nghe đúng.
- Chỉ **một** model TV, **một** phiên bản webOS (22). Không suy ra webOS 4/5/6/23+.
- Kiểm tra bằng thư viện nhạc thật của chủ dự án trên MinimServer (192.168.x.17:9790/9791), chỉ đọc 2–3 giây mỗi bài.
- **Chưa thử:** USB (không có USB cắm vào lúc thử), standby thật, Quick Start+, Magic Remote/IR (S6 phím), Simulator.

## Kết quả

| Spike | Câu hỏi | Kết quả đo | Kết luận |
|---|---|---|---|
| **S2 JS service** | Node, module | `node v12.21.0`, arm, uid 6239; `dgram`, `net`, `http`, `https`, `os`, `fs`, `crypto`, `child_process`, `webos-service` đều `require` được | **Đạt** |
| S2 SSDP | UDP multicast từ service | `createSocket`, `bind`, `addMembership`, `send` tới `239.255.255.250:1900` đều **ok**; nhận **40 phản hồi** (Synology DSM 192.168.x.17, MinimServer, Windows Media Server 192.168.x.22, và chính TV) | **Đạt — UPnP discovery khả thi** |
| S2 listen | TCP/HTTP listener trên service | `listen(0.0.0.0:8898)` ok, **`curl` từ máy khác trong LAN (192.168.x.73) nhận 200** | **Đạt** |
| S2 vòng đời | Service sống bao lâu | Không có hoạt động: **chết sau ~5–6 giây** (cổng bị từ chối). Giữ bằng **`activityManager.create`** hoặc **subscription Luna đang mở**: cả hai còn sống ≥ 46 giây (chưa đo dài hơn) | **Đạt có điều kiện** — phải giữ sống chủ động; độ bền dài hạn **chưa đo** |
| S2 SOAP/CORS | `XHR POST` + `SOAPAction` từ app tới LAN | Tới MinimServer `…/ContentDirectory-1/control`: **HTTP 200, đọc được nội dung**; `fetch` GET `device.xml`: 200. Duyệt gốc: "1093 albums", "6453 items" | **Đạt với MinimServer** — CORS **không** chặn trường hợp này. Chưa thử Synology/Windows/Plex/Jellyfin; **không suy ra mọi server** |
| S2 mạng | IP TV | `connectionmanager/getStatus` trả `wired.ipAddress` = 192.168.x.63 (cả `com.webos.service.…` và `com.palm.…`) | **Đạt** (Ethernet; Wi-Fi chưa thử) |
| **S1 USB (Luna)** | `mediaindexer` | `com.webos.service.mediaindexer`: **"Service does not exist"** | **Không có** trên TV này |
| S1 | `pdm` | `getAttachedStorageDeviceList`: **"Denied method call"** (service có, app bị từ chối) | **Chặn** (chưa thử `requiredACG`; ACG chưa có hiệu lực ở webOS 22 theo tài liệu) |
| S1 service `fs` | Đọc `/tmp/usb` từ JS service | `/tmp/usb` đọc được nhưng **rỗng (0 mục)** vì **không cắm USB**; `/media/internal` đọc được (7 mục), ghi `/media/internal` **ok** | **CHƯA KẾT LUẬN** — cần lặp lại với USB cắm vào |
| S1 `file://` | `<audio>`/XHR | **Chưa thử** (không có đường dẫn USB) | Chưa biết |
| **S3 `canPlayType`** | MIME | `probably`: mp3, aac, `mp4;mp4a.40.2`, flac, ogg-vorbis, ogg-opus, webm-opus. `maybe`: mp4, x-m4a, wav, x-wav, ogg. **Rỗng**: ALAC, x-flac, aiff, opus (MIME), DSF, DFF, WMA, L16 | Khớp bảng LG ở mức rộng; ALAC/AIFF/DSD/WMA **không hỗ trợ** theo `canPlayType` |
| S3 phát thật qua HTTP (từ MinimServer) | `<audio>` | **PLAYING:** FLAC 16/44.1, **24/44.1, 24/88.2, 24/192**, FLAC 16/48, WAV 16/44.1 (bắt đầu phát 0,3–1,1 s). **LỖI `Format error` (code 4):** DSF DSD64 | **FLAC tới 24/192 giải mã/phát được** (chưa biết đầu ra); **DSD không** |
| S3 seek | `currentTime=120` | **seeked sau 187 ms**; `Range` trả **206** (`content-range` đúng) | **Đạt** |
| S3 đổi bài | khoảng trống | đổi `src` khi `ended` → `playing` sau **362 ms** | **Không gapless**; có khoảng lặng ~0,36 s (một phương án; chưa thử preload/`Web Audio`) |
| S3 hai `<audio>` | đồng thời | phần tử thứ hai phát thì phần tử đầu **bị tạm dừng** | Xác nhận: **một luồng một lúc** |
| S3 autoplay | `play()` không có thao tác người dùng | **được phát** (không bị chặn) | **Đạt** |
| S3 blob | `blob:` | `<img>` từ blob **ok**; `<audio>` từ blob WAV tự tạo **lỗi `Format error`** (chưa rõ do blob hay do WAV tự tạo; WAV qua HTTP phát được) | Ảnh bìa dùng blob được; **không** dùng blob cho âm thanh cho tới khi kiểm lại |
| **S4 vòng đời** | Home 30 s | Đưa về Home: `visibilitychange: hidden`; trong 30,9 s **không có mẫu nào của JS** và **`currentTime` không tăng** (nhạc ngừng); quay lại: `visible` + `webOSRelaunch`, JS và `<audio>` **tiếp tục** (không mất trạng thái) | **Không có nhạc nền** khi rời app (webOS 22, Home). **Standby/Quick Start+ chưa thử** |
| **S5 lưu trữ** | `localStorage` | ghi 1 MB-ký-tự liên tiếp: được **4**, lần thứ 5 `QuotaExceededError` (≈ **4 M ký tự**, không phải 16 MB/6 MB) | **Hạn mức ≈ 4 MB** → chỉ mục lớn **không** dùng `localStorage` |
| S5 | IndexedDB | ghi 20 MB **ok** | Đạt; **độ bền sau rút điện/khởi động lại chưa kiểm** |
| S6 | Màn hình | `innerWidth×Height` = **1920×1080, DPR 2**, `deviceInfo` 3840×2160 (panel UHD) | Xác nhận canvas 1080p, TV nâng tỉ lệ ×2 |
| S6 | `webOS`, `PalmServiceBridge` | `window.webOS` **không có** (chưa nạp webOSTV.js); `PalmServiceBridge` **có** và hoạt động; `webOSSystem` có | Luna gọi được không cần thư viện |

## Tác động lên kết luận Phase 0

Cập nhật so với `PHASE_0_FEASIBILITY.md` (viết trước spike):
1. **UPnP Control Point khả thi** trên webOS 22: SSDP, HTTP, TCP listen đều chạy trong JS service. Điều kiện: giữ service sống và thiết kế để app là nguồn sự thật (service có thể chết).
2. **SOAP từ chính web app chạy được** với MinimServer → có thể duyệt thư viện DLNA ngay trong app, không bắt buộc qua service (cần kiểm thêm server khác).
3. **Phát trên TV bằng `<audio>` khả thi cho FLAC tới 24/192, WAV, MP3, AAC, Vorbis, Opus (Ogg/WebM)**; DSD/ALAC/AIFF/WMA không.
4. **USB vẫn chưa kết luận.** `mediaindexer` không có; `pdm` bị từ chối; còn lại đường `fs` trong service + `file://` cần USB cắm vào để thử.
5. **Không nhạc nền, không gapless, một luồng một lúc**, `localStorage` ≈ 4 MB.
6. Mô hình B (loa UPnP kéo từ NAS) và mô hình A (phát tại TV) **đều khả thi về mặt kỹ thuật**; còn quyết định sản phẩm.

## Còn lại (cần bạn)
- ~~USB~~: **chủ dự án quyết định không cần USB trên TV này (2026-12-02)** → S1 dừng ở kết quả hiện có (`mediaindexer` không có, `pdm` bị từ chối, `fs`/`file://` chưa thử). Không còn là điều kiện cho MVP.
- **Standby thật** và Quick Start+: cần bạn tắt/mở TV trong lúc app đang phát.
- Magic Remote/IR (S6): cần bấm remote khi app đang mở (app đã log `keyCode`).
- Thử thêm webOS khác (nếu có TV thứ hai) trước khi chọn phiên bản tối thiểu.
- App thử **vẫn đang cài** trên TV (`vn.kutit.spike`) và service đang giữ cổng; chưa gỡ.
