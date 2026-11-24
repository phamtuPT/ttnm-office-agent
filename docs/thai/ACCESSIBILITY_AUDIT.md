# Rà soát khả năng tiếp cận và cải tiến giao diện Tuần 6

Tài liệu tổng hợp kết quả kiểm tra khả năng tiếp cận (Accessibility) và các cải tiến giao diện thực hiện ở Tuần 6 dựa trên kết quả đánh giá Nielsen, Cognitive Walkthrough và phản hồi độ trễ trong `docs/EVAL.md`.

## 1. Các cải tiến giao diện đã thực hiện

1. **Hiển thị rõ bước `"Đang lập kế hoạch…"` khi chờ phản hồi đầu tiên (`ChatPanel.tsx`):**
   - Trong đánh giá độ trễ (`docs/EVAL.md`), thời gian tới token đầu ở p90 có thể lên tới ~6,8–9,6 giây. Trước đây giao diện chỉ hiện dòng chữ tĩnh `"Đang xử lý…"`.
   - Cải tiến mới phân biệt 2 giai đoạn: ngay sau khi người dùng gửi yêu cầu và chưa có bước công cụ nào xuất hiện, giao diện hiển thị `"Đang lập kế hoạch…"` kèm biểu tượng xoay và `role="status"`; khi trợ lý đã bắt đầu chạy các công cụ và chờ tổng hợp câu trả lời, giao diện chuyển sang `"Đang xử lý…"`.
2. **Nâng độ tương phản chữ phụ chế độ sáng đạt chuẩn WCAG AA (`styles.css`):**
   - Token `--muted` cũ (`#6f747d`) trên nền vùng nội dung `--surface` (`#f1f2f4`) và nền hàng `--row` (`#f5f6f7`) có tỉ lệ tương phản ~`4,19:1 – 4,24:1`, thấp hơn ngưỡng WCAG 2.1 AA (`4,5:1`) cho cỡ chữ thường.
   - Đã điều chỉnh `--muted` ở chế độ sáng sang `#5f646d`, nâng độ tương phản lên **`5,28:1` trên `--surface`** và **`5,87:1` trên `--card`** mà vẫn giữ rõ phân cấp thị giác với `--ink` và `--ink-2`.

## 2. Bảng kiểm khả năng tiếp cận trên toàn ứng dụng

| Hạng mục | Thực hiện trong mã nguồn | Trạng thái |
|---|---|---|
| Điều hướng lưới Excel bằng bàn phím | Mẫu `role="grid"`, `aria-activedescendant`, phím mũi tên, `Shift + Mũi tên`, `F2`, `Enter`, `Tab`, `Escape`, `Delete` và hỗ trợ bộ gõ tiếng Việt IME (`key === "Process"`) trong `PreviewPane.tsx` | Đạt (có kiểm thử tự động trong `grid.test.tsx` & E2E) |
| Nhãn cho trình đọc màn hình | Toàn bộ nút chỉ có icon đều gắn `aria-label`; hộp thoại có `role="dialog"` + `aria-modal="true"`; khối tool có `role="log"`; dòng trạng thái có `role="status"`; toast lỗi có `role="alert"`; câu hỏi SUS dùng `<fieldset>` + `<legend class="sr-only">` và `<input type="radio">` thật | Đạt |
| Viền tiêu điểm bàn phím | `:focus-visible` màu `--blue` dày `2px` trên mọi phần tử tương tác; ô đang sửa trên lưới dùng một viền vuông sát mép ô không bị chồng viền | Đạt |
| Thị giác màu & chuyển động | Bảng màu biểu đồ Okabe–Ito an toàn mù màu; `@media (prefers-reduced-motion: reduce)` tắt toàn bộ hiệu ứng chuyển động; hỗ trợ đầy đủ chế độ sáng/tối | Đạt |
| Kiểm tra thực tế với trình đọc màn hình hệ điều hành | Cấu trúc ARIA đã kiểm tra qua cây DOM và Testing Library; buổi chạy kiểm chứng thủ công với NVDA/Narrator trên Windows sẽ thực hiện cùng đợt thử nghiệm người dùng cuối kỳ | Ghi nhận phạm vi |
