# HTA cho Word và PowerPoint

## HTA 3 — Rà soát hợp đồng Word

Mục tiêu 0 là làm rõ điều khoản và giữ nguyên số tiền, ngày tháng, công thức.

1. Chọn hợp đồng và đọc dàn ý, chỉ số đoạn.
2. Xác định đoạn cần sửa và các dữ kiện phải giữ.
3. Yêu cầu đề xuất chỉnh sửa bằng Track Changes và nhận xét giải thích.
4. Đọc bản đề xuất, so sánh câu cũ/câu mới và đối chiếu dữ kiện.
5. Mở tệp Word để chấp nhận hoặc từ chối thay đổi.
6. Khi kết quả sai, hoàn tác yêu cầu hoặc gửi lại yêu cầu cụ thể.

Kế hoạch 0 thực hiện 1 → 2 → 3 → 4 → 5. Nếu chỉ số đoạn đã thay đổi, quay lại 1. Nếu dữ kiện bị đổi hoặc mất công thức, thực hiện 6 rồi lặp từ 2. Với yêu cầu viết lại trực tiếp, word_rewrite_paragraphs kiểm tra số và công thức trước khi ghi. Với Track Changes, người dùng vẫn phải đọc và quyết định chấp nhận trong Word.

Ánh xạ gồm word_inspect, word_suggest_edit, word_add_comment, word_rewrite_paragraphs. Tệp hop-dong.docx và de-toan.docx cung cấp đầu vào đối chiếu. Kiểm thử test_features.py và test_math.py bao phủ nhận xét, đề xuất sửa, số liệu và công thức.

## HTA 4 — Tạo bài trình chiếu có kiểm tra bố cục

Mục tiêu 0 là tạo bài trình chiếu 16:9 từ dàn ý đã duyệt.

1. Chuẩn bị số slide, nội dung ngắn, hình ảnh, bảng số liệu và ghi chú.
2. Chọn mẫu và bảng màu, xác định bố cục từng slide.
3. Tạo slide rồi thêm bảng, biểu đồ hoặc hình khối theo yêu cầu.
4. Kiểm tra bố cục bằng pptx_check_layout.
5. Sửa các slide báo tràn chữ, chồng lấn hoặc vượt mép.
6. Xem trước và mở PowerPoint để kiểm tra hiển thị, biểu đồ, ghi chú.
7. Lưu bài trình chiếu.

Kế hoạch 0 thực hiện 1 → 2 → 3 → 4. Nếu có lỗi, thực hiện 5 rồi lặp 4. Khi hết lỗi tự động, thực hiện 6 → 7. Nếu bước 6 phát hiện vấn đề hiển thị, quay lại 5. Khi mẫu người dùng không tồn tại, chọn lại mẫu ở bước 2. Khi thao tác sai slide, đọc lại chỉ số bằng pptx_inspect trước khi sửa. Khi một yêu cầu làm hỏng bố cục đã duyệt, hoàn tác trước khi thử phương án khác.

Ánh xạ gồm pptx_create_presentation, pptx_add_slide, pptx_set_text, các tool bảng/biểu đồ/hình khối và pptx_check_layout. Các bộ test_design.py, test_layout_check.py, test_features.py và eval/layout_eval.py cung cấp bằng chứng tự động.
