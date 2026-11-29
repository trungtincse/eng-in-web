# Term Highlighter – Chrome extension

Lưu cụm từ kèm **định nghĩa / ghi chú** và **đường link**, rồi tự động **highlight** cụm từ đó ở mọi trang web. Rê chuột lên chữ được tô sẽ hiện định nghĩa và link.

## Cài đặt

1. Mở `chrome://extensions`
2. Bật **Developer mode** (góc trên bên phải)
3. Bấm **Load unpacked** → chọn thư mục này (`eng-in-web`)
4. (Tuỳ chọn) Ghim icon extension lên thanh công cụ

## Sử dụng

| Việc cần làm | Cách làm |
|---|---|
| Lưu cụm từ | Bôi đen → chuột phải → **Lưu cụm từ "…"**, hoặc nhấn `Alt+Shift+S` |
| Xem định nghĩa | Rê chuột lên chữ được highlight |
| Sửa / xoá | Bấm **✎ Sửa** trong tooltip, hoặc mở popup rồi bấm vào cụm từ |
| Quản lý nhanh | Bấm icon extension: tìm kiếm, thêm, sửa, xoá, bật/tắt highlight |
| Xem tất cả (toàn trang) | Popup → **Mở toàn trang ↗**, hoặc chuột phải icon → **Options** |
| Sao lưu | Popup → **Xuất JSON** / **Nhập JSON** |

- Khớp không phân biệt hoa/thường, chỉ khớp nguyên từ (`learning` không khớp trong `machinelearning`).
- Nội dung load động (SPA, infinite scroll) cũng được highlight.
- Số cụm từ tìm thấy trên trang hiện ở badge của icon.
- Đổi phím tắt tại `chrome://extensions/shortcuts`.
- Dữ liệu lưu trong `chrome.storage.local` (chỉ trên máy này).

## Cấu trúc

- `manifest.json` – cấu hình MV3
- `background.js` – menu chuột phải, phím tắt, badge
- `content.js` / `content.css` – highlight, tooltip, hộp thoại lưu (Shadow DOM)
- `common.js` – helper dùng chung (lưu trữ, chuẩn hoá link)
- `popup.html` / `popup.js` / `popup.css` – popup quản lý nhanh
- `manage.html` / `manage.js` / `manage.css` – trang xem tất cả cụm từ
