# KutitTV — Phase 1: Thiết kế kiến trúc và giao diện

Ngày 2026-12-02 · Trạng thái: **prototype giao diện + lõi điều hướng; CHƯA có phát nhạc thật, chưa có thư viện thật, chưa cài lên TV.** Mọi dữ liệu trong prototype là **dữ liệu mẫu** (nhãn "BẢN THỬ GIAO DIỆN · DỮ LIỆU MẪU" luôn hiện trên màn hình).

## 1. Quyết định đã chốt (có thể đảo lại nếu bạn không đồng ý)

| Quyết định | Chọn | Lý do |
|---|---|---|
| Mô hình sản phẩm | **A trước** (phát trên TV bằng `<audio>`), **B sau** (UPnP renderer) | Spike chứng minh cả hai khả thi; A không phụ thuộc loa ngoài |
| Nguồn nhạc | **DLNA/UPnP qua mạng** (+ HTTP). **Không USB** | Chủ dự án không cần USB; `mediaindexer` không tồn tại, `pdm` bị từ chối trên webOS 22 |
| webOS tối thiểu | **webOS 6 (Chromium 79)**; thử nghiệm duy nhất hiện tại: webOS 22 | Mã dùng ES2017, cấm `?.`/`??` (có test chặn). webOS 4/5 cần transpile: ngoài phạm vi |
| Công nghệ | HTML5 + CSS3 + JS thuần, không framework, không bundler | Nhẹ cho CPU/RAM TV; DOM luôn ≤ ~60 phần tử/màn hình |
| ID gói | `vn.kutit.tv` | webOS cấm `com.lge/com.webos/com.palm`; **cần bạn xác nhận** |
| Canvas | **1920×1080** cố định | Web app LG không có UI 4K; TV tự nâng ×2 (đã đo: `innerWidth 1920`, DPR 2 trên TV 4K) |
| Lề an toàn | 5% (96×54 px), chỉnh 0/3/5/7% trong Cài đặt | LG không có tài liệu overscan |
| Màu | Nền `#0a0a0b`, chữ `#f4f2ed`, **một** màu nhấn `#f0b35a` | Typography-first, ít màu |
| Ngôn ngữ | Tiếng Việt (mặc định), English | Giống Kutit |

> **Cập nhật 2026-12-02 (cuối Phase 1/đầu Phase 2):** (1) `appinfo.json` **bắt buộc** có `"disableBackHistoryAPI": true`, nếu không webOS tự xử lý phím Back và **thoát app** (đã gặp và đã xác nhận sửa trên TV). (2) Theo phản hồi "menu hơi nhiều và rối mắt", rail rút từ 12 xuống **6 mục**: Trang chủ · Đang phát · **Thư viện** (gộp Bài hát/Nghệ sĩ/Album/Thể loại/Thư mục) · Tìm kiếm · **Danh sách phát** (Yêu thích là mục đầu) · Cài đặt. Hàng đợi mở từ nút "Hàng đợi" ở màn Đang phát.

## 2. Hệ thống giao diện (typography-first)

- **Không icon, không card, không bóng/gradient trang trí**; chỉ nhãn chữ. Artwork là phần tử hình ảnh duy nhất (hiện là gradient mẫu theo mã album; ảnh thật ở Phase 3).
- Cỡ chữ: tiêu đề màn hình 96 px (weight 200), hero 112 px, nội dung 28 px, phụ 22 px (**tối thiểu 20 px** theo checklist LG). Chiều cao dòng 88 px, nút 80 px, mục rail 68 px.
- **Focus = khối đảo màu** (nền kem, chữ đen) — nhìn rõ từ xa, không dựa vào viền mỏng. Màu nhấn chỉ cho: bài đang phát, thanh tiến trình, nút bật (Ngẫu nhiên/Lặp/Yêu thích), thanh "mục hiện tại" ở rail.
- Chuyển động: **không animation** (chỉ `transform` 1,5 s cho chống lưu ảnh nếu bật). Không blur, không backdrop.
- Cỡ lưới: 5×2 ô (285×384 px); danh sách 8 dòng. Mọi danh sách/lưới được **cửa sổ hóa** (`Collection`): chỉ vẽ phần nhìn thấy, dù thư viện 20.000 bài.

## 3. Các màn hình (12) và hành vi

| Màn hình | Nội dung | Điều khiển |
|---|---|---|
| Home | "Tiếp tục nghe" (tên bài 112 px), nút, hàng "Nghe gần đây" 5 album | 5 hướng; OK mở album/phát |
| Now Playing (toàn màn hình, ẩn rail) | Artwork 700 px, tên bài 104 px, nghệ sĩ, album·năm, **dòng định dạng chỉ hiện khi có trong metadata** (`FLAC · 24-bit · 192 kHz`), tiến trình, 7 nút, "Tiếp theo" | Trái/Phải trên thanh tiến trình = ∓10 s; Back về Home |
| Bài hát | Tất cả bài, sắp theo Tên/Nghệ sĩ | OK phát từ bài đó |
| Nghệ sĩ → Album → Bài | Danh sách → lưới → danh sách có "Phát tất cả/Ngẫu nhiên" | Back lùi từng cấp |
| Album | Lưới bìa 5×2 | |
| Thể loại, Danh sách phát, Yêu thích | Danh sách → chi tiết | |
| Thư mục | Duyệt cây (nghệ sĩ / album / bài) kèm đường dẫn | Mẫu cho DLNA Browse ở Phase 4 |
| Tìm kiếm | Bàn phím ảo a–z, 0–9, dấu cách, xóa; kết quả tức thì bên phải; **không phân biệt dấu** ("trinh" ra "Trịnh") | Phải → kết quả, Trái → bàn phím |
| Hàng đợi | Danh sách có đánh dấu bài đang phát | OK nhảy tới bài |
| Cài đặt | Ngôn ngữ, lề an toàn, chống lưu ảnh; Giới thiệu: Phan Kim Phụng, github.com/PhungP | OK đổi giá trị |

## 4. Điều khiển TV

- **Phím** (xác nhận ở Phase 0): ←↑→↓ 37–40, OK 13, **Back 461**, Play 415, Pause 19, Stop 413, FF 417, RW 412 (chỉ trên remote thường). Ở trình duyệt thêm Esc/Backspace = Back. Phím media toàn cục (không phụ thuộc màn hình).
- **Quy tắc focus:** luôn có đúng **một** phần tử focus; Rail ↔ nội dung bằng Trái/Phải; Back: lùi cấp → về rail → về Home → thoát app (`webOSSystem.platformBack`). Màn Now Playing không có rail: Back về Home.
- **Điều hướng hình học** (`core/nav.js`): các nhóm nút/bàn phím chọn ô kế theo vị trí thật trên màn hình, ưu tiên ô thẳng hàng; danh sách/lưới dùng chỉ số (không phụ thuộc DOM).
- **Magic Remote (con trỏ):** hover đặt focus, click kích hoạt, con lăn cuộn danh sách. **Chưa thử trên Magic Remote thật** (spike S6 chưa chạy).
- Ràng buộc cố ý: mọi chức năng cơ bản dùng được chỉ bằng remote, không cần chuột/bàn phím.

## 5. Kiến trúc mã (đã tạo)

```
app/                      (gói webOS, vn.kutit.tv)
  appinfo.json            requiredACG: []  (prototype không gọi Luna)
  index.html css/ (tokens.css, app.css)
  js/core/                LÕI THUẦN (UMD, không DOM) — chạy test bằng Node
    nav.js                nextFocus (hình học), gridMove, windowStart, bảng phím
    search.js             chỉ mục token-prefix, bỏ dấu tiếng Việt
    i18n.js               vi / en
    fixtures.js           thư viện MẪU (548 bài, 56 album) — bỏ ở Phase 3
    player-stub.js        HỢP ĐỒNG PlaybackController + đồng hồ giả (KHÔNG phát âm thanh)
  js/ui/                  dom.js (h, Group, art), collection.js (danh sách/lưới cửa sổ hóa), screens.js (12 màn), main.js (rail, zone, phím, cài đặt)
tests/                    core.test.js (11 test), browser-crawl.js (crawl focus trong trình duyệt/TV)
spike/                    mã thử Phase 0 (vứt đi)
```

**Hợp đồng giữa UI và engine** (`StubPlayer` → Phase 2 thay bằng `PlaybackController` + `HtmlAudioPlayer`): `state {track, queue[], index, playing, pos, shuffle, repeat}`; `setQueue(list,start)`, `play/pause/toggle`, `next/prev`, `seek`, `jump`, `toggleShuffle`, `cycleRepeat`, `on/off(fn)`. UI **không** gọi `<audio>`, không giữ trạng thái phát; đổi màn hình không làm phát lại (trạng thái nằm ở player).
**Luồng sự kiện:** UI → lệnh → Player → sự kiện `state` → mọi màn hình đang mở vẽ lại phần của mình (Now Playing, mini-player ở rail).

## 6. Kiểm chứng đã làm

| Việc | Kết quả | Loại bằng chứng |
|---|---|---|
| `node --test tests/` | **11/11 đạt** (điều hướng hình học, lưới, cửa sổ hóa, mã phím, tìm kiếm bỏ dấu, 20.000 bài build+query < 3 s/200 ms, fixtures, i18n, StubPlayer, **không có `?.`/`??` trong mã**) | Test tự động (Node 26) |
| Crawl focus 12 màn × 8 chuỗi phím | **0 vấn đề**: luôn đúng 1 focus, trong vùng an toàn, không phần tử dưới lề, 0 lỗi JS | Trình duyệt xem trước 1920×1080, phím giả lập |
| Luồng Nghệ sĩ→Album→Bài→Back×4, đổi ngôn ngữ/lề, tìm "trinh" | Đúng | Trình duyệt xem trước |
| `ares-package` | `build/vn.kutit.tv_0.1.0_all.ipk` (≈14 KB), không cảnh báo ACG | Công cụ chính thức |
| **TV LG thật** | **Chưa cài, chưa thử** | — |
| Magic Remote / remote IR / chữ trên TV / độ tương phản thực tế / đọc từ khoảng cách xa | **Chưa kiểm** | — |

## 7. Giới hạn của prototype (không che giấu)

- Mọi thứ liên quan phát nhạc là **giả**: `StubPlayer` không phát âm thanh; thời gian chạy là đồng hồ giả. Nút "Yêu thích" chỉ đổi cờ trong bộ nhớ (không lưu).
- Cài đặt (ngôn ngữ, lề, chống lưu ảnh) lưu `localStorage`; **chống lưu ảnh** chỉ dịch giao diện ±4 px mỗi phút (chưa đánh giá hiệu quả; TV hiện tại là LCD).
- Artwork là gradient mẫu. Bàn phím ảo chỉ Latin/số (tìm kiếm không cần dấu). Chưa kiểm chữ dài/tên rỗng/metadata thiếu ngoài vài trường hợp mẫu.
- Chưa thiết kế: màn hình lỗi (mất mạng, file hỏng), tiến độ quét, trạng thái "đang tải" — thuộc Phase 2–4.
- Danh sách mẫu 548 bài; **hiệu năng với 10.000+ bài trên TV chưa đo** (chỉ test Node cho chỉ mục tìm kiếm).

## 8. Việc tiếp theo (đề xuất, chờ duyệt)

1. **Bạn xem prototype** (trình duyệt: `python3 -m http.server 8765 --directory app`; hoặc cài IPK lên TV khi bạn cho phép) và cho phản hồi giao diện.
2. **Phase 2 — Music Engine:** `HtmlAudioPlayer` (một `<audio>`, xử lý lỗi/mất mạng, khoảng lặng ~0,36 s đã đo), `PlaybackController`, `QueueManager` (dùng lại `queue.js` của Kutit), `StorageManager` (IndexedDB cho thư viện vì `localStorage` chỉ ≈4 MB), lưu/khôi phục hàng đợi.
3. **Phase 3/4:** `NetworkSourceManager` + `UPnPController` (SSDP/SOAP/Browse đã khả thi ở spike; duyệt SOAP từ app chạy được với MinimServer), `LibraryManager`, tag/ảnh bìa (dùng lại `tags.js`).

Quyết định còn mở cho bạn: ID gói `vn.kutit.tv`; webOS tối thiểu = 6; có cần thử Magic Remote/standby (S4/S6) trước Phase 2 hay không; cho phép cài prototype lên TV.
