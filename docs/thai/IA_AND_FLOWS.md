# Kiến trúc thông tin và luồng sử dụng

Tài liệu xác định cấu trúc điều hướng, phân vùng thông tin trên từng màn hình và các luồng tương tác chính của người dùng với hệ thống.

## 1. Cấu trúc định tuyến và phân cấp màn hình

Ứng dụng sử dụng định tuyến hash nhẹ trên trình duyệt (`frontend/src/router.ts`) dùng chung thanh cửa sổ `TopBar`:

- `#/` — **Trang chủ (`HomePage`):** Tạo phiên mới theo loại tệp (Excel, Word, PowerPoint, tải tệp có sẵn), tìm kiếm, lọc theo định dạng, sắp xếp và quản lý các phiên gần đây.
- `#/s/<sessionId>` — **Không gian làm việc (`WorkspacePage`):**
  - **Thanh cửa sổ (`TopBar`):** Logo, dải tab phiên đang mở (`openTabs`, tối đa 6 tab), đổi tên phiên trực tiếp, nút **Hoàn tác yêu cầu**, trạng thái mô hình AI + nhãn PII, chuyển sáng/tối, mở hộp thoại Cài đặt.
  - **Cột trái (`ChatPanel`):** Lịch sử hội thoại, dòng kế hoạch `① → ② → ③`, khối nhật ký tool, thẻ thay đổi tệp, dải chip ngữ cảnh (tệp đang mở, vùng chọn, ảnh đính kèm) và ô soạn thảo đa phương thức (gõ, dán/chọn ảnh, nút micro, Gửi/Dừng).
  - **Cột phải (`FileList` + `PreviewPane`):** Dải tab tệp trong phiên, nút tải tệp lên / kéo thả tệp, tiêu đề & hành động phiên bản (Hoàn tác, Làm lại, Lịch sử, Tải về), vùng xem trước theo định dạng tệp.
- `#/sus` và `#/sus/ket-qua` — **Khảo sát khả dụng (`SusPage`, `SusResultsPage`):** Phiếu 10 câu chuẩn Brooke (1996) và bảng tổng hợp thống kê kèm xuất CSV.
- **Đăng nhập (`AuthPage`):** Hiển thị có điều kiện khi máy chủ bật `AUTH_ENABLED=true`.

## 2. Các luồng sử dụng chính

### Luồng L1 — Bắt đầu phiên mới hoặc tải tệp lên
1. Tại `#/`, người dùng chọn một trong 4 ô bắt đầu (ví dụ **Bảng tính**) hoặc kéo thả tệp `.xlsx`/`.docx`/`.pptx` vào phiên.
2. Hệ thống tạo phiên kèm tệp khởi tạo, mở `#/s/<id>`, ghim tab phiên lên thanh cửa sổ và hiển thị ngay nội dung tệp ở cột phải.

### Luồng L2 — Giao việc có giới hạn vùng sửa và theo dõi tiến trình
1. Người dùng kéo chọn vùng ô `B2:D10` trên lưới Excel (hoặc bấm chọn các đoạn Word / slide PowerPoint).
2. `ChatPanel` hiển thị chip **Chỉ sửa trong: `tệp › Sheet!B2:D10`** (khác với khi chỉ bấm 1 ô đơn lẻ sẽ hiện **Ô đang chọn** làm điểm neo).
3. Người dùng gửi yêu cầu → hệ thống hiển thị trạng thái xử lý, tách dòng kế hoạch `① → ② → ③`, cập nhật từng bước trong khối công cụ và tự làm mới khung xem trước kèm tô màu cam nhạt các ô/đoạn/slide vừa thay đổi.
4. Nếu trợ lý gọi công cụ có nguy cơ xoá dữ liệu (`destructive`), `ConfirmDialog` bật lên yêu cầu người dùng xác nhận trước khi thực thi.

### Luồng L3 — Nhập yêu cầu bằng giọng nói hoặc hình ảnh
1. Người dùng bấm nút Micro (`VoiceButton`): chữ đang nhận dạng hiện tạm ở dòng `interim`; câu đã chốt được nối vào `textarea` và đặt lại con trỏ để người dùng sửa lỗi chính tả trước khi nhấn `Enter`.
2. Nếu trình duyệt từ chối quyền micro hoặc không hỗ trợ Web Speech API, hệ thống chuyển sang ghi âm gửi máy chủ hoặc hiện thông báo hướng dẫn rõ ràng qua toast.
3. Khi dán hoặc chọn ảnh, hệ thống kiểm tra định dạng (PNG/JPEG/WEBP/HEIC/GIF) và dung lượng (≤ 10 MB), hiện ảnh thu nhỏ trong chip đính kèm trước khi gửi.

### Luồng L4 — Kiểm tra khác biệt và hoàn tác
1. Người dùng sửa tay trực tiếp một ô trên lưới Excel (`Enter`/`Tab` lưu, `Esc` huỷ) hoặc nhận kết quả từ trợ lý; mỗi lần ghi tạo một phiên bản mới (`v2`, `v3`…).
2. Khi kết quả chưa đúng ý, người dùng có thể: (a) bấm **Hoàn tác yêu cầu** trên `TopBar` để lùi toàn bộ thay đổi của lượt chat vừa rồi, (b) bấm **Hoàn tác / Làm lại** trên từng tệp, hoặc (c) mở **Lịch sử** (`HistoryDialog`) để xem diff chi tiết (`del`/`ins`) và khôi phục về phiên bản bất kỳ.
