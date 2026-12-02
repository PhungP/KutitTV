# KutitTV — Phase 3: Thư viện

Ngày 2026-12-02 · Nguồn: **DLNA/UPnP (MinimServer của chủ dự án)**; USB không thuộc phạm vi. Gói `build/vn.kutit.tv_0.3.2_all.ipk` đã cài trên TV. 37 test Node đạt.

## 1. Đã làm
| Việc | Chi tiết |
|---|---|
| **Album đúng hơn** | Gộp theo `tiêu đề album + thư mục chứa` (bỏ thư mục `CD1/Disc 2` cuối để đĩa đôi vẫn là một album). Nhiều nghệ sĩ trong một album → một album, nghệ sĩ "Nhiều nghệ sĩ". Thiếu tag album → lấy tên thư mục |
| **Ảnh bìa thật** | Lưới Album và hàng "Nghe gần đây" dùng `albumArtURI` của server qua `ArtworkManager` (song song 3, LRU 200, cache lỗi 20 s); chưa tải được thì giữ gradient |
| **Danh sách phát (UI)** | Màn "Danh sách phát": Yêu thích, Nghe gần đây (tự ghi khi bài thực sự phát), danh sách người dùng, "+ Danh sách mới". Màn Đang phát có nút "Thêm vào DS" → chọn danh sách. Trong danh sách có nút "Xóa danh sách". Lưu bền (localStorage) |
| **Hủy quét** | Cài đặt → "Quét lại thư viện" thành "Dừng quét" khi đang quét; hủy giữ nguyên thư viện cũ; tiến độ hiện ở góc phải trên |

## 2. Đo trên TV thật (webOS 22, MinimServer, 6.453 bài)
| Thử | Kết quả |
|---|---|
| Số album | **1.706 → 1.171** (server tự báo 1.093 ở nút gốc; hai số không cùng định nghĩa). 145 album tuyển tập; 577 album 1 bài (đĩa đơn thật hoặc thư mục lẫn nhiều album) |
| Số nghệ sĩ | 1.075 → 514 |
| Ảnh bìa trong lưới | 7/10 ô đã có ảnh thật sau 2,5 s (còn lại đang tải/không có ảnh); 1.641/1.706 album có URL ảnh |
| Danh sách phát | tạo, thêm bài, ghi gần đây, xóa: đúng (kiểm bằng gọi trực tiếp + phím) |
| Hủy quét | dừng sau 4 s (đã được 2.000 bài), `scanning=false`, thư viện giữ 6.453 |
| Crawl focus 12 màn × 8 chuỗi phím, dữ liệu thật | **0 lỗi** (bắt được một lỗi: hàng nút màn Đang phát tràn lề phải khi thêm nút thứ 5; đã chuyển nút sang hàng trên) |

Đo bằng inspector; **không ai xem màn hình TV hay nghe**.

## 3. Giới hạn / chưa làm (không che giấu)
- **Chưa đọc tag thật** để sửa album/nghệ sĩ: mọi thứ dựa trên DIDL + tên thư mục. `MetadataReader` có sẵn nhưng server media không gửi CORS nên app **không đọc được byte** từ nó (đã nêu ở Phase 2); cần JS service (Phase 4).
- Nghệ sĩ của bài trong tuyển tập không có mục riêng (chỉ album "Nhiều nghệ sĩ").
- 577 album 1 bài: chưa phân biệt đĩa đơn thật với thư mục dồn nhiều album khác nhau.
- Quét vẫn chạy **toàn bộ rồi mới thay thư viện** (18,5 s); chưa quét tăng dần theo từng lô, chưa quét định kỳ/phát hiện thay đổi.
- Chưa có đổi tên/sắp xếp lại bài trong danh sách phát; danh sách không đồng bộ qua thiết bị khác.
- Ảnh bìa chỉ kiểm bằng cờ tải ảnh thành công, **chưa xem bằng mắt** (độ nét, tỉ lệ, crop). Màn Đang phát dùng chung ảnh.
- Chưa thử: server DLNA khác, standby, Magic Remote/IR thật, soak 8 giờ (Phase 5).

## 4. Đề xuất tiếp
**Phase 4 — mạng:** SSDP tự tìm server (cần JS service giữ sống, đã chứng minh khả thi ở spike), chọn/nhập server bằng remote thay cho `localStorage`, proxy Range cho đọc tag, và (nếu bạn muốn) UPnPController (mô hình B). Trước đó nên **nhìn thử trên TV** để chốt giao diện với ảnh bìa thật.
