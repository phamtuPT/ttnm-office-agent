# Đặc tả Wireframe và Prototype giao diện

Tài liệu mô tả cấu trúc khung dây (wireframe), các trạng thái tương tác trong prototype và quy tắc bố cục cho hai màn hình chính cùng hệ thống hộp thoại.

## 1. Khung bố cục Trang chủ (`#/`)

```
+-----------------------------------------------------------------------------------+
| [Logo] [Trang chủ (đang mở)] [Tab phiên 1 x] [+]     [Ô tìm kiếm...] [AI] [Theme] |
+-----------------------------------------------------------------------------------+
|  TRỢ LÝ TÀI LIỆU OFFICE                                                           |
|  Bắt đầu làm việc mới                                                             |
|  +-----------------+ +-----------------+ +-----------------+ +-----------------+  |
|  | [Hình bảng SVG] | | [Hình trang chữ]| | [Hình slide]    | | [Hình tải lên]  |  |
|  | Bảng tính       | | Tài liệu        | | Bản trình chiếu | | Mở tệp có sẵn   |  |
|  +-----------------+ +-----------------+ +-----------------+ +-----------------+  |
|                                                                                   |
|  Phiên làm việc gần đây (N)     [Tất cả][Bảng tính][Tài liệu][Slide] [Mới sửa v]  |
|  +--------------------+ +--------------------+ +--------------------+             |
|  | [Ảnh xem trước tệp]| | [Ảnh xem trước tệp]| | [Ảnh xem trước tệp]|             |
|  | Doanh thu Q3       | | Hợp đồng dịch vụ   | | Báo cáo tiến độ    |             |
|  | Bảng tính · 5p     | | Tài liệu · 1g      | | Trình chiếu · hôm qua|           |
|  +--------------------+ +--------------------+ +--------------------+             |
+-----------------------------------------------------------------------------------+
```

## 2. Khung bố cục Không gian làm việc (`#/s/<id>`)

```
+-----------------------------------------------------------------------------------+
| [Logo] [Trang chủ] [Doanh thu Q3 x] [+]       [Tên phiên ✎] [Hoàn tác yêu cầu] ⚙ |
+-----------------------------------+-----------------------------------------------+
| HỘI THOẠI (340–420px)             | TỆP & XEM TRƯỚC (1fr, nhận kéo-thả tệp)      |
|                                   | [so-lieu.xlsx v3] [bao-cao.docx v1] [+ Tải]   |
|               [Tô đỏ ô âm B2:D10] | so-lieu.xlsx  [Đã sửa 3 ô] [↶][↷][Lịch sử][↓] |
| [① Đọc bảng → ② Định dạng có ĐK] | [Sheet 1] [Thống kê]                          |
| +-------------------------------+ | [B4    ] fx =SUM(B2:B3)                       |
| | o o o  công cụ · 2 bước       | | +----+---------+-----------+                  |
| | > excel_read_range ✓ Đọc ô    | | |    |    A    |     B     |                  |
| | > excel_format_cells ✓ Định.. | | |  1 | Tháng   | Doanh thu |                  |
| +-------------------------------+ | |  2 | 1       |       100 |                  |
| [so-lieu.xlsx · v3 — Định dạng..] | |  3 | 2       |       150 |                  |
| Đã tô màu các giá trị âm.         | |  4 | Tổng    |       250 |                  |
|                                   | +----+---------+-----------+                  |
| [Chỉ sửa trong: so.xlsx›S!B2:D10 x]| [Biểu đồ SVG trong sheet]                    |
| +-------------------------------+ |                                               |
| | Nhập hoặc nói yêu cầu...      | |                                               |
| | [Ảnh] [Mic] Enter gửi  [Gửi]  | |                                               |
| +-------------------------------+ |                                               |
+-----------------------------------+-----------------------------------------------+
```

## 3. Các trạng thái Prototype bắt buộc (bao gồm luồng Micro)

1. **Luồng Micro 4 trạng thái (`VoiceButton`):**
   - *Mặc định (`idle`):* Nút tròn viền mờ, nhãn `Nhập bằng giọng nói`.
   - *Đang nghe (`listening`):* Nút chuyển đỏ có hiệu ứng nhịp (`pulse`), chữ đang nói hiện tức thời ở dòng tạm bên trên nút Gửi; bấm lần nữa để dừng và giữ nguyên văn bản trong ô soạn.
   - *Đang nhận dạng máy chủ (`transcribing`):* Biểu tượng xoay khi trình duyệt không có Web Speech API và phải gửi bản ghi âm lên `/api/sessions/<id>/transcribe`.
   - *Lỗi quyền / thiếu thiết bị:* Khi người dùng chặn quyền micro (`not-allowed`) hoặc máy không có micro, bật toast góc dưới phải nêu rõ cách cấp lại quyền trên thanh địa chỉ trình duyệt hoặc gõ trực tiếp yêu cầu.
2. **Trạng thái khung xem trước theo loại tệp:**
   - *Excel:* Chuyển sheet, thanh công thức hiển thị công thức gốc khi ô hiển thị giá trị đã tính, chọn ô đơn / kéo chọn vùng, nhấp đúp hoặc nhấn `F2` để sửa trực tiếp.
   - *Word:* Chuyển đổi giữa chế độ **Dàn ý** (chọn đoạn để giới hạn vùng sửa, hiển thị công thức KaTeX) và **Bản in** (`docx-preview` kèm hậu xử lý công thức trong Shadow DOM).
   - *PowerPoint:* Chuyển đổi giữa **Ảnh slide** (khi máy chủ có LibreOffice) và **Dàn ý 16:9** (luôn khả dụng, cho phép chọn nhiều slide).
3. **Đáp ứng màn hình hẹp (`< 860 px`):** Bỏ bo góc khung ngoài, đẩy khung xem trước tài liệu lên trên và khung hội thoại xuống dưới để người dùng vẫn đối chiếu được nội dung tệp trên màn hình nhỏ.
