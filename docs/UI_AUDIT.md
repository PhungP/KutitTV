# KutitTV — UI Audit (Bước A)

Nền: v0.11.0, `git status` sạch, `node --test tests/` = 88/88 xanh. Ảnh "trước": `docs/ui-shots/before-*.png` (1920×1080, Edge headless, dữ liệu mẫu 548 bài; font hệ thống thay cho LG Smart UI nên chỉ để so bố cục). Chưa cài gì lên TV.

## Phát hiện chung
- `tokens.css` chỉ có màu/cỡ chữ rời rạc; nhiều số "cứng" nằm trong `app.css` (60–104 px, 24–30 px…), không có thang chữ/khoảng cách. Hai khối "home v2"/"now playing v2" ghi đè khối v1 trong cùng file → khó đọc, dễ lệch.
- Tiêu đề màn hình 96 px nhẹ (200) chiếm ~160 px chiều cao ở **mọi** màn hình, kể cả màn hình danh sách; không có phân cấp giữa "tên trang" và nội dung.
- Focus = khối trắng đảo màu (đạt yêu cầu tương phản) nhưng được dùng cho cả hàng dài full-width → rất nặng mắt. Nút luôn có viền 2 px → "hộp trong hộp".
- Trạng thái "đang chọn" của rail chỉ là vạch cam 6 px + đổi màu; chữ không-chọn dùng `--faint` (#67645e, tương phản ≈ 3.6:1 trên nền, dưới ngưỡng 4.5:1).
- Dòng "BẢN THỬ GIAO DIỆN · DỮ LIỆU MẪU"/trạng thái quét nằm góc phải, màu #4a4843 gần như vô hình.

## Từng màn hình
| Màn hình | Vấn đề | Giữ | Cải tiến | Bỏ |
|---|---|---|---|---|
| Home | Tiêu đề "Trang chủ" 96 px lặp với rail; ảnh bìa chỉ 200 px nhỏ so với tên bài; chip định dạng là 3 ô viền; chỉ một hàng tile 140 px; trống ~45% màn hình; 3 hàng tile (gần đây / thư mục / yêu thích) cạnh tranh nhau | Logic nguồn dữ liệu (recents, gợi ý, thư mục gần đây, yêu thích), nút Phát/Đang phát | Hero kiểu biên tập: ảnh lớn bên phải, tên bài lớn, nghệ sĩ/album/năm, định dạng dạng chữ; một hàng "gần đây" duy nhất; yêu thích và thư mục gần đây thành nút chữ | Tiêu đề lớn, hàng tile thứ 2–3, chip viền |
| Rail | Cỡ chữ 30 px tốt; mục chọn chỉ có vạch cam; chữ dim thấp tương phản; không có đường nối với nội dung; mini now-playing đặt lệch trái 96 px so với mục menu (126 px) | Số mục, thứ tự, điều khiển remote | Căn lề thống nhất, đường kẻ dọc mảnh, mục đang chọn màu nhấn, mini-player thẳng cột | — |
| Library (Thư mục / lưới) | Nút viền cao 80 px ×5 chiếm cả hàng; ô lưới caption 26 px bị cắt 1 dòng; pager "1–10 / 548" đứng trơ; ở demo "0 thư mục" | Cây thư mục thật, Lưới/Danh sách, mở gần đây, nhớ vị trí | Thanh công cụ dạng chữ gạch chân; caption 2 dòng; pager nhỏ cạnh tiêu đề | Viền nút |
| Bài hát | Hàng 88 px có số thứ tự, tiêu đề, "nghệ sĩ · album", thời lượng; bài đang phát chỉ đổi màu chữ; ♥ chèn trước tiêu đề | Cột, windowing 8 hàng | Vạch/chấm nhấn cho bài đang phát, thời lượng căn phải số tabular, ♥ nhỏ ở cột phải | — |
| Album / Nghệ sĩ / Thể loại | Lưới tốt về tỷ lệ; caption tên album bị cắt; nghệ sĩ/thể loại là hàng text trơn | Ô vuông 100%, outline focus | Caption 2 dòng + năm; hàng danh sách cùng kiểu hàng bài hát | — |
| Now Playing | Tên bài 84 px ở khối cao 190 px để trống khi chỉ 1 dòng (khoảng trống lớn giữa tên bài và nghệ sĩ); chip viền; 10 nút viền trong 2 hàng; nút thiết bị tách riêng ở góc trên; không phân biệt rõ TV/Cast/UPnP ngoài tên; dòng trạng thái lạc loài | Toàn bộ điều khiển, tìm tua ±10 s, hint nhãn nút, chọn thiết bị, hàng "tiếp theo" | Cột thông tin bám theo nội dung (không khối cao cố định), định dạng dạng chữ, nhãn đầu ra "TV/Google Cast/UPnP · tên", thanh tiến trình mảnh + thời gian, nút không viền | Chip viền, nút thiết bị trùng lặp ở góc |
| Search | Khoảng trống 130 px trên ô nhập; bàn phím 10 cột sát lưới; các nút "Xóa/Xóa hết/Dấu cách" cỡ khác phím | Bộ chuẩn hóa tiếng Việt, kết quả bên phải | Rút ô nhập lên, kết quả liền kề, phím gạch mảnh | — |
| Playlists | Hàng full-width trắng khi focus; không phân biệt Yêu thích / Gần đây / do người dùng tạo | Tạo, đổi tên, sửa, xóa | Nhãn nhóm bên trái ("Hệ thống/Của tôi") | — |
| Cloud | "Cài đặt từ điện thoại — QR" nằm cùng cấp OneDrive; trạng thái chỉ là chữ bên phải, không phân biệt màu giữa chưa cấu hình/đã đăng nhập/lỗi | Luồng xác thực, QR, thư mục | Trạng thái có chấm màu (xám/nhấn/đỏ) + nhãn; nhóm "Thiết lập" và "Nguồn" | — |
| Settings | 11 dòng phẳng, không nhóm, phải cuộn 2 trang; khối "about" dính sát dòng cuối (cuộn chồng); mục kỹ thuật (máy chủ, URL) xen giữa mục giao diện | Tất cả tùy chọn đang tồn tại (không thêm giả) | Nhóm: Giao diện / Thư viện / Phát lại / Âm thanh / Mạng / Cập nhật; nhãn nhóm ở cột trái; about thành dòng cuối cố định | — |
| Màn con (textEntry, devices, queue, cloudSetup/Login/Folder, pickList) | Dùng chung khung, kế thừa các vấn đề trên | Cấu trúc | Hưởng thang token mới | — |

## Ràng buộc đã chốt cho Bước B
- Chỉ đổi: `tokens.css`, `app.css`, `theme-glass.css` (tương thích), và **markup/trình bày** trong `app/js/ui/screens.js` + `main.js` (không đụng engine, PlaybackController, Library, UPnP/Cast, Cloud, OTA, Storage, khóa lưu trữ).
- Không blur/backdrop-filter ở theme mặc định; không gradient trang trí (ảnh bìa mẫu giữ gradient vì là placeholder thay ảnh thật).
- Giữ 1920×1080, lề an toàn, windowing Collection 8 hàng / 5×2 ô.
- Nhãn thật, không icon thay chữ; icon chỉ ở Now Playing (điều khiển phát) như cũ.
