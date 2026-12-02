# KutitTV — Hoàn thiện chức năng (sau Phase 6)

Ngày 2026-12-02 · Gói hiện hành: **0.7.1** (`build/vn.kutit.tv_0.7.1_all.ipk`, SHA-256 trong `build/*.sha256`; thay 0.6.0 trong `PHASE_6_RELEASE.md`). 49 test Node đạt. Đã cài trên TV.

## Đã làm
| Mục | Chi tiết |
|---|---|
| Màn nhập chữ bằng remote | Bàn phím ảo dùng chung (a–z, 0–9, ký tự URL, dấu cách, xóa, xóa hết, Xong) |
| Nhập địa chỉ server thủ công | Cài đặt → "Nhập địa chỉ server": kiểm tra thật (tải `device.xml`, phải có ContentDirectory) trước khi lưu; sai thì báo lỗi và ở lại. Dùng khi SSDP không tới được (khác mạng con) |
| Danh sách phát | **Đổi tên** (bàn phím ảo), **Sửa** (bật/tắt chế độ xóa bài: OK = xóa bài khỏi danh sách), Xóa danh sách |
| Âm lượng loa mạng | Khi "Phát tới" là loa: hiện "Âm lượng N" ở màn Đang phát và hai nút Âm lượng −/+ (bước 5) |
| Rời app khi phát ra loa | Khi app bị ẩn thì **tạm dừng loa** (JS bị đóng băng, không còn theo dõi được); TV tự dừng như cũ |

## Kiểm chứng trên TV (qua inspector)
- Nhập URL sai (192.168.x.99:1) → "Không đọc được máy chủ này: network", ở lại màn nhập. Nhập URL đúng → lưu, xóa thư viện cũ, nạp lại và quét: 6.453 bài.
- Danh sách phát: tạo, thêm 3 bài, vào Sửa, xóa 1 bài bằng phím → còn 2; các nút Phát tất cả/Ngẫu nhiên/Sửa/Đổi tên/Xóa danh sách hiện đúng.
- Chọn loa WXC-50: đọc được âm lượng (50), hiện hai nút âm lượng; **bố cục** Now Playing 3 hàng nút, crawl focus 12 màn + màn Đang phát (loa) + màn nhập chữ: **0 lỗi, 0 phần tử dưới lề**. (Lần đầu thử 6 nút trên một hàng tràn lề phải → đã chuyển sang hàng thứ ba.)

## CHƯA kiểm chứng / chưa làm
- **Chưa thực sự đổi âm lượng loa** (chỉ đọc): bạn chưa cho phép chỉnh âm lượng Yamaha; `setVolume` dùng mã Kutit, chưa chạy trên thiết bị này.
- **Rời app khi phát ra loa**: logic có, chưa thử bằng nút Home thật.
- Luồng "Đổi tên" qua bàn phím chưa chạy đến cùng trên TV (chỉ chạy màn nhập và `rename` của engine bằng test).
- Bàn phím ảo chỉ Latin/số: tên danh sách không gõ được dấu tiếng Việt.
- **Không làm:** quét tăng dần (cần sửa `dlna.js` của Kutit, mà bản vendor giữ nguyên) và sắp xếp lại thứ tự bài trong danh sách.
- Vẫn còn nguyên các mục chưa kiểm ở `PHASE_6_RELEASE.md` §4 (soak 8 giờ, standby, Magic Remote/IR, webOS khác, server/loa khác).
