# Cập nhật OTA (phần web, có ký số)

**Cách hoạt động.** Vỏ ứng dụng (`app/index.html`, `app/shell/*`) được đóng gói trong IPK và nạp phần web (`js/`, `css/`) hoặc từ IPK, hoặc từ một *bundle* đã cài trong IndexedDB.
1. Cài đặt → Cập nhật → "Kiểm tra bản mới": app gọi `api.github.com/repos/PhungP/KutitTV/releases/latest`, tìm asset `kutittv-web-<ver>.json`.
2. Nhấn lần nữa để cài: tải bundle `{manifestText, sig, files}`, kiểm tra chữ ký ECDSA P-256/SHA-256 trên manifest bằng khoá công khai nhúng trong `shell/boot.js`, rồi SHA-256 từng file. Sai chữ ký/hash, phiên bản không lớn hơn bản đang chạy (chống hạ cấp), hoặc cần vỏ mới hơn → từ chối.
3. Nhấn lần nữa để khởi động lại vào bản mới. Không cài tự động.

**Khôi phục.** Mỗi lần khởi động bản OTA tăng bộ đếm `pending`; sau 6 giây chạy ổn app gọi `KT_OTA.markGood()`. Nếu bộ đếm ≥ 2 lúc khởi động (bản mới treo/sập), bundle bị xoá và app quay lại bản trong IPK.

**Không cập nhật được bằng OTA:** JS service `vn.kutit.tv.svc`, `appinfo.json`, `index.html`, `shell/`.

**Khoá ký.** Khoá riêng ở `~/.kutittv/ota-private.pem` (ngoài repo, không commit; mất khoá = phải phát hành IPK mới với khoá công khai mới). Phát hành: tăng `version` trong `app/appinfo.json`, `node tools/release.js sign`, tạo GitHub Release `v<ver>` kèm `dist/kutittv-web-<ver>.json` (và IPK).
