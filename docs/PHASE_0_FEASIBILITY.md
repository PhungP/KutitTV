# KutitTV — Phase 0: Báo cáo khả thi

> **CẬP NHẬT 2026-12-02 (sau spike trên TV LG 75NANO76SQA, webOS 22):** nội dung dưới đây được viết **trước** khi có số đo. Nhiều mục "Chưa biết" đã có kết quả (UPnP/SSDP, listen, CORS, định dạng FLAC 24/192, hạn mức localStorage, nền) — xem `SPIKE_RESULTS_2026-12-02.md`. Các mục còn thật sự chưa biết: USB, standby, Magic Remote, các phiên bản webOS khác.


Ngày: 2026-12-02 · Trạng thái: **nghiên cứu tài liệu + đọc source; CHƯA có bất kỳ bằng chứng nào từ TV LG thật** · Chưa viết app, chưa commit/push/release, chưa cài lên TV.

Quy ước độ chắc chắn: **Cao** = trang tài liệu chính thức nêu rõ · **Vừa** = tài liệu gián tiếp / diễn đàn nhân viên LG / nguồn cộng đồng có nhiều người xác nhận · **Thấp** = suy luận hoặc không tìm thấy bằng chứng · **Chưa biết** = phải thử trên TV.
Lưu ý phương pháp: nội dung trang LG được thu thập qua công cụ tóm tắt bằng mô hình; các bảng quyết định (định dạng, phiên bản Node/Chromium) nên được **đọc lại trực tiếp một lần** trước khi Phase 1 dựa vào chúng. Mọi URL gốc ở `PLATFORM_COMPATIBILITY.md`.

## 1. Kết luận ngắn

| Hạng mục | Kết luận Phase 0 | Chắc chắn |
|---|---|---|
| Tiền đề "Kutit là app Android" | **Sai.** Kutit hiện tại là app **Samsung Tizen 6.5** (JS + service Node 12). Bản Android là repo khác (`PhungP/GRAPE2Play`) | Cao (đọc source) |
| Port trực tiếp Kutit sang webOS | **Không.** Phần UI/lõi logic thuần JS dùng lại được nhiều; phần mạng, USB, service nền phải viết lại | Cao |
| Phát nhạc trên chính TV (HTML5 `<audio>`) | **Khả thi** cho MP3/WAV/FLAC/OGG (theo bảng LG); 24-bit, 192 kHz, ALAC, AIFF, DSD **không có tài liệu** → phải thử | Cao (bảng) / Chưa biết (thực tế) |
| Đọc USB trực tiếp | **Rủi ro cao nhất. Tài liệu LG không có API.** Nhân viên LG nhiều lần nói "app không truy cập được USB" (2023–2026). Hướng duy nhất còn lại: `mediaindexer` (chỉ có trong tài liệu webOS OSE) hoặc `file://` — chưa có bằng chứng | Vừa (phủ định) |
| UPnP/DLNA Control Point | **Chưa biết.** Không có API SSDP/UPnP cho app bên thứ ba; web app không có UDP; SOAP từ web app vướng CORS. Khả thi **chỉ khi JS service dùng được `dgram`/`http`** — tài liệu không nói | Thấp |
| TV tự host HTTP server (như Kutit) | **Chưa biết, nghiêng không khả thi** cho app store: service "không chạy liên tục", không có tài liệu về `net.listen`. Bù lại: renderer có thể kéo thẳng từ NAS/DLNA, TV không cần host | Thấp |
| Nhạc nền / standby | **Không có tài liệu; nên giả định không hỗ trợ.** App ẩn bị tạm dừng và có thể bị kill khi thiếu RAM | Vừa |
| Điều khiển volume | Chỉ `setMuted`, `volumeUp`, `volumeDown`; **không đọc được mức hiện tại** | Cao |
| Bit-perfect / chọn đầu ra | **Không tuyên bố được.** Không có API chọn đầu ra; đường giải mã là của TV | Cao |
| Cài lên TV thật | Dev Mode + `ares-*`, **không thấy yêu cầu chứng chỉ ký** (khác Samsung) | Cao |

## 2. Phát hiện nền tảng về Kutit (đọc source, không dựa README)

- Repo: `ref/Kutit` (clone `PhungP/Kutit` @ `560d1ed` "KutitPlay 1.9.1"), ~20.000 dòng, không sửa gì. `git status` sạch.
- `app/config.xml`: widget Tizen, `required_version="6.5"`, privilege `internet`, `filesystem.read`, `application.launch`, khai báo `tizen:service` nền.
- Kiến trúc: giao diện (Chromium 85) + **service nền Node 12.16.3** giữ máy chủ HTTP, hàng đợi và giám sát loa; Worker `net`/`media` dùng `tizentvwasm.SocketsManager` (UDP/TCP) — **chỉ có trên Tizen**.
- Mô hình sản phẩm: **TV không giải mã**. TV quét SSDP, điều khiển loa UPnP bằng SOAP, loa kéo byte gốc qua HTTP. Không có EQ/ReplayGain/gapless/chuyển mã (ghi rõ trong `docs/FEATURE_IMPLEMENTATION_STATUS.md` của Kutit).
- `src/core` (UMD, không DOM, không socket) **trùng byte-by-byte** với `app/core` (`diff -rq` không khác). Đây là phần tái sử dụng chính.
- Bằng chứng thiết bị của Kutit: chỉ **một** TV (Samsung S95B) và **một** loa (JBL L75ms). Nhiều mục là "NODE TESTED" hoặc "MOCKED", không phải "TV VERIFIED". Tôi lấy đúng nhãn của họ và không nâng cấp.

Sự khác biệt này đổi cách đọc brief: brief mô tả **hai** mô hình khác nhau (xem §4).

## 3. Test hiện có của Kutit

`node --test test/` trên Node v26.13.0: **277 test — 271 đạt, 2 lỗi, 4 bỏ qua**, ~14 s.
- 2 lỗi (`tags-formats` "existing formats now also report their codec", "lyrics: …"): `ENOENT` vì thiếu `server/track.flac` (và `playtest/track.mp3` cho scanner). Hai thư mục này nằm trong `.gitignore` của Kutit nên không có trong clone. **Không phải lỗi logic**; chưa thể chạy 2 test này nếu không có file mẫu.
- Test chạy trên Node 26, service Samsung chạy Node 12, chính Kutit ghi chưa chạy trên Node 12. Với webOS, service có thể là Node 8/12/16/20 tùy năm TV → cần chạy lại trên đúng phiên bản (Phase 2).

## 4. Hai mô hình sản phẩm — cần chủ dự án chọn

**Mô hình A — Phát trên chính TV.** TV giải mã bằng `<audio>`, ra loa/ARC/optical của TV. Hợp với brief ("AudioPlayer", "HTML5 Audio", "ReplayGain", "gapless"). Hạn chế: một phần tử `<audio>`, không crossfade, không phân tích phổ (`createMediaElementSource` không hỗ trợ), gapless không có tài liệu, không nhạc nền, không điều khiển đầu ra.

**Mô hình B — Control Point + UPnP renderer (như Kutit).** TV điều khiển loa mạng. Hợp với brief §3.4. Phụ thuộc hoàn toàn vào việc JS service dùng được UDP/HTTP; nếu không, mô hình B **không thực hiện được** trên webOS. Với nguồn DLNA/NAS, loa có thể kéo thẳng URL của NAS (Kutit đã làm: trường `direct` trong `queueops`), nên TV **không bắt buộc** host server; chỉ nguồn USB mới cần TV host.

Đề xuất: lõi dùng chung cho cả hai, **A là mục tiêu MVP**, **B là Phase 4 chỉ khi spike S2 đạt**. Xem `ARCHITECTURE_PROPOSAL.md`.

## 5. Các điểm chặn và spike go/no-go (cần TV thật, cần bạn cho phép)

Tất cả chỉ là app thử tối giản chạy ở Developer Mode, **không chạm app khác**. Tôi sẽ không cài gì lên TV khi chưa được phép.

| Spike | Câu hỏi | Cách thử | Quyết định |
|---|---|---|---|
| **S1 – USB** | Có đọc được USB không? | (1) `luna://com.webos.service.mediaindexer` `getDeviceList`/`getAudioList`; (2) `luna://com.webos.service.pdm` `getAttachedStorageDeviceList`; (3) `audio.src='file:///tmp/usb/...'`; (4) `fetch` có Range tới `file://`; (5) `fs.readdirSync('/tmp/usb')` từ JS service | Cả 5 thất bại ⇒ **không có app USB phát hành được trên store**; chỉ còn nguồn mạng hoặc homebrew/root (ngoài phạm vi) |
| **S2 – Service mạng** | JS service có `dgram` multicast, `http` client, `net.listen`? | `dgram` M-SEARCH, `http.request` SOAP Browse, `net.createServer().listen`; trên 1 TV webOS 22+ và 1 TV webOS 5/6 | Thất bại ⇒ bỏ UPnP Control Point; SOAP từ web app chịu CORS |
| **S3 – Âm thanh** | Định dạng thật sự phát được? | `canPlayType` + phát FLAC 16/44.1, 24/48, 24/96, 24/192, ALAC `.m4a`, AIFF, DSF, Opus, AAC; ghi `error`/`canplaythrough` | Điền bảng định dạng |
| **S4 – Vòng đời** | Nhạc có sống khi Home/standby/Quick Start+? | Phát, bấm Home, mở app khác, standby, ghi `visibilitychange` | Quyết định "nhạc nền" có trong MVP hay không |
| **S5 – Lưu trữ** | Quota/độ bền localStorage, IndexedDB | Ghi 6 MB localStorage + 20 MB IndexedDB, rút điện, đọc lại | Chọn nơi lưu chỉ mục |
| **S6 – Remote** | Mã phím, chế độ con trỏ | Log `keyCode`/`key` trên Magic Remote và remote IR | Focus manager |

## 6. MVP đề xuất (điều kiện hóa theo spike)

**MVP-Core (không phụ thuộc spike, có thể test bằng Node + Simulator):** Music Engine (AudioPlayer, QueueManager, PlaybackController), thư viện/index/tìm kiếm trên dữ liệu có sẵn, Favorites/Recent/Playlist, lưu hàng đợi, khung giao diện typography-first, quản lý focus 5-way/Magic Remote, i18n vi/en.

> **Quyết định 2026-12-02:** chủ dự án **không cần USB** → USB Library **ra khỏi MVP** (không thử thêm S1). Nguồn MVP là DLNA/UPnP qua mạng (đã có bằng chứng ở `SPIKE_RESULTS_2026-12-02.md`).

**MVP-Source (cần ít nhất MỘT nguồn nhạc thật qua spike):**
- Nếu S1 đạt → USB Library (+ duyệt thư mục, bìa, tag).
- Nếu S1 hỏng nhưng S2 đạt → nguồn DLNA/UPnP qua JS service.
- Nếu cả hai hỏng → báo cáo trước khi chọn: nguồn HTTP/WebDAV do người dùng nhập (chịu CORS), hoặc dừng. **Không** làm giao diện giả.

Chức năng hoãn (đã nằm ngoài khả năng chứng minh): bit-perfect, ReplayGain/gapless (chưa có tài liệu; chỉ làm khi S3 chứng minh), DSD/ALAC (chưa có tài liệu), nhạc nền/standby, đọc mức volume.

## 7. Quyết định cần chủ dự án

1. Chọn mô hình A, B hay "A trước, B nếu S2 đạt" (khuyến nghị).
2. Cho phép/không cho phép cài app thử (S1–S6) lên TV LG thật; cung cấp model TV + phiên bản webOS.
3. Phiên bản webOS tối thiểu: đề xuất tạm **webOS 6 (2021, Chromium 79)**, mục tiêu tốt nhất webOS 22+ (Node 12 cho service). webOS 4/5 sẽ cần transpile (Chromium 53/68, Node 0.12/8). Cần bạn quyết định có phải hỗ trợ TV 2018–2020 không.
4. `ref/Kutit` đang nằm trong thư mục dự án: giữ làm tham chiếu chỉ đọc, hay đưa ra ngoài?
5. Tên gói/ID: `id` webOS không được bắt đầu bằng `com.palm/com.webos/com.lge`; đề xuất `vn.kutit.tv` (chờ bạn xác nhận).

Chưa có checkpoint nào được commit. Phase 1 chỉ bắt đầu sau khi bạn duyệt báo cáo này.
