# Google Cast

JS service (`vn.kutit.tv.svc`, cần cài lại IPK) tìm loa bằng mDNS (`_googlecast._tcp`) và giữ một phiên CASTV2 (TLS, cổng 8009) mở bằng subscription Luna. App điều khiển Default Media Receiver (`CC1AD845`): nạp URL nhạc, phát/tạm dừng/tua/dừng, đọc âm lượng. Loa tự kéo URL từ máy chủ nhạc (không qua TV).

**Đã thử trên TV thật (2026-12-02):** thấy 3 thiết bị (Google Home Mini, JBL L75ms, một Android TV box); với JBL L75ms: kết nối, phát FLAC, tạm dừng, phát tiếp, tua, dừng đều chạy; âm lượng đọc được. **Chưa thử:** Home Mini, Android TV, nhóm loa, nhạc >16-bit/48 kHz (loa có thể hạ mẫu), máy chủ cần xác thực, chạy lâu. Không tuyên bố bit-perfect. Một lần thử đầu thấy loa dừng bất thường khi vừa tiếp tục phát, hai lần sau không lặp lại (chưa rõ nguyên nhân; có thể do thiết bị khác điều khiển cùng lúc).
