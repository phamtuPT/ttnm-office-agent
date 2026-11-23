# Công cụ Office và cách kiểm tra

## Chạy ứng dụng trên Windows

Từ thư mục gốc dự án, tạo môi trường Python và cài thư viện.

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
cd backend
../.venv/Scripts/python.exe -m uvicorn app.main:app --port 8000
```

Trong terminal thứ hai, chạy frontend.

```powershell
cd frontend
npm ci
npm run dev
```

Nhà cung cấp mặc định là mock để thử giao diện. Chọn và cấu hình nhà cung cấp LLM trong cài đặt khi cần xử lý yêu cầu tự do. Xem README.md và docs/LLM.md để cấu hình.

## Excel

Các tool gồm excel_inspect, excel_read_range, excel_create_workbook, excel_add_sheet, excel_write_cells, excel_format_range, excel_conditional_format, excel_add_chart, excel_delete_sheet, excel_sort_range và excel_set_filter.

Ví dụ đầu vào cho excel_write_cells với tệp đã có trong phiên.

```json
{
  "file": "doanh-thu.xlsx",
  "sheet": "Sales",
  "cells": [{"ref": "B14", "value": "=SUM(B2:B13)"}]
}
```

Kết quả gồm số ô đã ghi và thông tin ô bị ghi đè. Công thức được kiểm tra trước khi lưu. Excel/LibreOffice tính lại giá trị công thức khi mở tệp. Giới hạn đọc và ghi mỗi lần là 500 ô. Sắp xếp giữ giá trị, style, ghi chú và liên kết của từng ô. Vùng có công thức hoặc ô gộp cần được xử lý trước khi sắp xếp.

## Word

Các tool gồm word_inspect, word_create_document, word_replace_paragraph, word_insert_paragraph, word_insert_image, word_insert_table, word_find_replace, word_rewrite_paragraphs, word_add_comment, word_suggest_edit và word_copy_style.

Chỉ số đoạn bắt đầu từ 0. Gọi word_inspect để lấy chỉ số hiện tại trước khi sửa. Khi chèn nhiều đoạn, gửi cùng một lời gọi để giữ đúng thứ tự. Công thức $...$ và $$...$$ được chuyển thành OMML có thể chỉnh sửa trong Office. Viết lại đoạn kiểm tra số/ngày và công thức. Track Changes được lưu trong tệp để người dùng duyệt bằng Word.

## PowerPoint

Các tool gồm pptx_inspect, pptx_create_presentation, pptx_set_text, pptx_set_notes, pptx_add_image, pptx_add_slide, pptx_delete_slide, pptx_move_slide, pptx_add_table, pptx_add_chart, pptx_add_shape, pptx_set_theme và pptx_check_layout.

Mẫu default_theme và default_plain dùng tỷ lệ 16:9. Bảng màu có clean, midnight và warm. Chỉ số slide/shape bắt đầu từ 0. Gọi pptx_inspect trước khi sửa để xác nhận chỉ số. Dùng pptx_check_layout sau khi thêm nội dung để tìm tràn chữ, chồng lấn và phần tử vượt mép. Bảng và biểu đồ được lưu ở dạng Office có thể chỉnh sửa.

## Công cụ dùng chung và tệp mẫu

format_keywords định dạng từ khóa trên ba loại tệp. ToolExecutor kiểm tra tham số và vùng chọn, ghi vào tệp tạm rồi cập nhật phiên bản khi thành công. Tác vụ phá hủy đi qua bước xác nhận. undo_last_request phục hồi các thay đổi của một yêu cầu.

Từ thư mục backend, xuất bộ tệp mẫu và manifest chứa hash, yêu cầu, tiêu chí kỳ vọng.

```powershell
../.venv/Scripts/python.exe -m eval.office_samples --output eval/results/office-samples
```

Lệnh yêu cầu một thư mục đích mới để bảo toàn các tệp đã có. Bộ xuất tái sử dụng 9 tệp đầu vào và 101 đặc tả tác vụ của bộ đánh giá nguồn. Chạy các yêu cầu tự do qua model cần cấu hình LLM và chi phí của nhà cung cấp.

Chạy kiểm thử trình duyệt với môi trường Python ở thư mục gốc.

```powershell
cd frontend
$env:E2E_PYTHON = (Resolve-Path ../.venv/Scripts/python.exe).Path
npm run e2e
```

Playwright sử dụng Edge trên Windows theo cấu hình mặc định và backend mock với dữ liệu tạm.
