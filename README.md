# TNhan Lịch

Ứng dụng lịch vạn niên (PWA) hiển thị **lịch Dương ↔ Âm** theo thuật toán Hồ Ngọc Đức, kèm Can Chi, 24 tiết khí, giờ Hoàng Đạo/Hắc Đạo, đếm ngược và nhắc ngày giỗ/kỷ niệm của gia đình. Chạy hoàn toàn offline, dữ liệu lưu cục bộ trên thiết bị, không quảng cáo, không gọi API ngoài.

## Tính năng

- **Lịch tháng**: lưới ngày Dương kèm số Âm, ngày lễ, Mùng 1/Rằm, hôm nay; chuyển tháng/năm mượt mà.
- **Hôm nay**: thông tin ngày (Can Chi ngày/tháng/năm), tiết khí sắp tới, giờ tốt trong ngày, ca dao và danh sách việc nên làm.
- **Đổi ngày**: chuyển đổi hai chiều Dương ↔ Âm (kể cả tháng nhuận) ngay trong app.
- **Đếm ngược & Kỷ niệm**: lưu sinh nhật, ngày giỗ, kỷ niệm theo **lịch Âm hoặc Dương**; tự tính ngày dương sắp tới, tuổi/kỷ niệm, xuất file `.ics` (RFC 5545) để nhập vào Lịch iPhone/Google Calendar.
- **Tìm kiếm (Ctrl+K)**: tra ngày lễ, tiết khí, kỷ niệm cá nhân.
- **Sao lưu**: xuất/nhập JSON đầy đủ.
- **Giao diện**: sáng/tối/theo hệ thống, 3 cỡ chữ (thường/lớn/rất lớn), tối ưu cho người lớn tuổi.

## Cài đặt PWA (dùng offline)

- **Android (Chrome)**: mở trang → menu ⋮ → **"Thêm vào màn hình chính"** / **"Cài đặt ứng dụng"**.
- **iPhone/iPad (Safari)**: mở trang → nút **Chia sẻ** → **"Thêm vào MH chính"**.

Sau khi cài, app mở được cả khi mất mạng (Service Worker cache toàn bộ tài nguyên).

## Đồng bộ gia đình qua `data/family-events.json`

App có thể đồng bộ ngày giỗ/kỷ niệm giữa nhiều máy **mà không cần API**: chỉ cần file `data/family-events.json` trong repo này.

Quy trình 3 bước (mục **Cài đặt → Đồng bộ file GitHub**):

1. Bấm **"Xuất family-events.json"** → tải file về.
2. Chép đè file vào `data/family-events.json` trong repo → `git push`.
3. Máy khác mở app (hoặc bấm **"Kiểm tra cập nhật ngay"**) sẽ tự gộp dữ liệu mới.

> ⚠️ **Cảnh báo**: nếu repo để **công khai**, chỉ nên ghi tên ngắn gọn (VD: *Giỗ ông nội*, *Sinh nhật mẹ*). **Không ghi** số điện thoại, địa chỉ, hay ghi chú riêng tư — nên bật tùy chọn **"Bỏ ghi chú chi tiết khi xuất file GitHub"** (mặc định bật sẵn). File JSON đi qua Git nên ai có link repo đều đọc được.

## Bộ công cụ TNhan cùng hệ

- [TNhan Garden](https://trannhantre349-netizen.github.io/tnhan-garden/) — chăm vườn
- [TNhan Office](https://trannhantre349-netizen.github.io/tnhan-office/) — 11 công cụ văn phòng
- [TNhan PDF](https://trannhantre349-netizen.github.io/tnhan-pdf/) — 17 công cụ PDF
- [TNhan Rescue](https://trannhantre349-netizen.github.io/tnhan-rescue/) — cứu hộ

## Phát triển

Vanilla JS thuần, không CDN, CSP nghiêm ngặt (`connect-src 'self'`). Kiểm thử:

```bash
node tests/check-static.mjs   # kiểm tra tĩnh + unit test lunar.js
node tests/test-cdp.mjs       # kiểm thử UI headless qua CDP (cần Chrome)
```
