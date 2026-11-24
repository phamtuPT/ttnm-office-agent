# Nghiên cứu giao diện từ các hệ thống tương tự

Khảo sát các công cụ kết hợp hội thoại AI với chỉnh sửa tài liệu văn phòng để xác định mô hình bố cục, cách hiển thị trạng thái agent và cơ chế kiểm soát lỗi phù hợp cho người dùng phổ thông.

## So sánh các hệ thống tham chiếu

| Hệ thống | Mô hình bố cục | Điểm mạnh | Hạn chế với bài toán Office đa phương thức |
|---|---|---|---|
| Microsoft 365 Copilot | Khung chat hẹp gắn bên phải ứng dụng Word/Excel/PowerPoint riêng lẻ | Tận dụng trình soạn thảo gốc, quen thuộc với người dùng Office lâu năm | Tách rời từng ứng dụng, khó chuyển nhanh giữa nhiều tệp `.xlsx`/`.docx`/`.pptx` trong cùng một phiên giao việc; thanh chat hẹp khó xem nhật ký bước công cụ |
| Google Docs / Sheets + Gemini | Trang chủ chọn mẫu đầu trang + danh sách tệp gần đây có ảnh thu nhỏ; panel trợ lý bên cạnh tài liệu | Điểm bắt đầu rất rõ ràng, giảm tải nhận thức khi mở ứng dụng lần đầu | Ít hiển thị minh bạch các bước công cụ đã gọi và khác biệt từng phiên bản khi trợ lý sửa hàng loạt |
| ChatGPT Canvas / Claude Artifacts | Chia đôi màn hình: hội thoại bên trái, khung xem trước kết quả trực tiếp bên phải | Phản hồi trực quan tức thì sau mỗi lượt yêu cầu; dễ bôi chọn một phần để yêu cầu sửa cục bộ | Chủ yếu làm việc trên Markdown/HTML/mã nguồn, không xem trước trực tiếp công thức Excel, dàn ý slide 16:9 hay định dạng tệp Office thật |

## Quyết định rút ra cho Office AI Agent

1. **Trang chủ kiểu chọn loại tệp kết hợp phiên gần đây:** Học theo Google Docs/Sheets với 4 ô hành động lớn (Bảng tính, Tài liệu, Bản trình chiếu, Mở tệp có sẵn) và lưới phiên gần đây có ảnh xem trước nội dung thật để người dùng quay lại công việc ngay.
2. **Không gian làm việc chia đôi cố định (Chat trái – Xem trước phải):** Kế thừa bố cục của Canvas/Artifacts nhưng đặt khung xem trước Office thật (lưới Excel có thanh công thức, Word dàn ý/bản in, PowerPoint 16:9) chiếm phần lớn diện tích phải; dải tab phiên trên thanh cửa sổ cho phép mở song song tối đa 6 phiên như trình duyệt.
3. **Minh bạch hoá hành động của AI và kiểm soát vùng sửa:** Khắc phục điểm mù của các trợ lý hộp đen bằng dòng kế hoạch `① → ② → ③`, khối nhật ký công cụ thu gọn được, thẻ báo thay đổi gắn số phiên bản (`v2`, `v3`) và chip ngữ cảnh phân biệt rõ **Ô đang chọn** (điểm neo) với **Chỉ sửa trong** (giới hạn vùng được phép ghi).
4. **Không tự động gửi giọng nói:** Với tiếng Việt có xen thuật ngữ Office (`SUM`, `B2:D10`, `slide`), kết quả nhận dạng luôn đưa vào ô soạn thảo để người dùng kiểm tra/chỉnh lại trước khi nhấn Gửi.
