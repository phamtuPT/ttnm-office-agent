# Đánh giá Heuristic theo 10 nguyên tắc của Nielsen

Đánh giá độc lập trên giao diện ứng dụng ở cả chế độ sáng/tối và hai kích thước màn hình (`1440×900`, `800×900`). Thang mức độ nghiêm trọng của Nielsen: `0` = không phải lỗi, `1` = thẩm mỹ nhỏ, `2` = lỗi nhẹ, `3` = lỗi lớn cần sửa, `4` = lỗi nghiêm trọng.

## Tổng hợp theo 10 nguyên tắc

| # | Nguyên tắc Nielsen | Hiện trạng đáp ứng trên giao diện | Vấn đề phát hiện (Mức độ) | Hướng xử lý |
|---|---|---|---|---|
| H1 | Hiển thị trạng thái hệ thống | Chấm kết nối WebSocket, dòng kế hoạch `①→②→③`, biểu tượng quay từng bước tool, số phiên bản `v1..vN`, trạng thái mic đang nghe | **(Mức 2)** Khoảng chờ 3–9 giây trước token đầu chỉ hiện chung `"Đang xử lý…"`, chưa cho biết trợ lý đang lập kế hoạch hay đang chạy công cụ | Tách thông báo `"Đang lập kế hoạch…"` ngay sau lượt gửi và gắn `role="status"` kèm icon quay (xử lý ở Tuần 6) |
| H2 | Tương đồng giữa hệ thống và thế giới thực | Thuật ngữ tiếng Việt tự nhiên (*Bảng tính, Dàn ý, Bản in, Hoàn tác yêu cầu*); thanh công thức `fx` và tên ô `A1` quen thuộc như Excel | **(Mức 0)** Tên hàm công cụ kỹ thuật có nhãn phụ tiếng Việt (`TOOL_LABELS`) bên cạnh | Giữ nguyên |
| H3 | Quyền kiểm soát và tự do của người dùng | Nút **Dừng** khi agent đang chạy, **Hoàn tác yêu cầu** toàn phiên, **Hoàn tác/Làm lại** từng tệp, khôi phục 20 thế hệ, `Esc` huỷ sửa ô, giọng nói không tự gửi | **(Mức 0)** Mọi thao tác sửa tay và sửa bằng AI đều lùi lại được | Giữ nguyên |
| H4 | Tính nhất quán và chuẩn mực | Màu loại tệp thống nhất toàn ứng dụng; phím tắt lưới Excel (`Arrow`, `Shift+Arrow`, `F2`, `Enter`, `Tab`, `Delete`) theo chuẩn ARIA grid | **(Mức 1)** Độ tương phản chữ phụ `--muted` trên nền `--surface` sáng đạt ~4,24:1, sát ngưỡng 4,5:1 | Điều chỉnh `--muted` chế độ sáng sang `#5f646d` để đạt > 5,2:1 (xử lý ở Tuần 6) |
| H5 | Phòng ngừa lỗi | Nút **Gửi** khoá khi ô trống hoặc mất kết nối; phiếu SUS khoá nút gửi khi chưa chọn đủ 10 câu; xác nhận trước khi xoá phiên hoặc chạy tool phá huỷ; phân biệt ô neo đơn với vùng khoá sửa | **(Mức 0)** Chặn sớm tệp ảnh sai định dạng hoặc > 10 MB trước khi tải lên | Giữ nguyên |
| H6 | Nhận biết thay vì phải nhớ | Hiển thị chip tệp đang mở và vùng chọn ngay trên ô soạn; thanh công thức luôn hiện công thức gốc của ô đang đứng; trang chủ có ảnh xem trước nội dung thật | **(Mức 0)** Không bắt người dùng nhớ tên sheet hay chỉ số đoạn/slide | Giữ nguyên |
| H7 | Linh hoạt và hiệu quả sử dụng | Kéo thả tệp, dán ảnh trực tiếp từ clipboard (`Ctrl+V`), `Enter` gửi nhanh, điều hướng và sửa ô trực tiếp bằng bàn phím, mở nhiều phiên bằng dải tab | **(Mức 1)** Chưa có phím tắt toàn cục để mở nhanh lịch sử phiên bản | Ghi nhận cho hướng phát triển tiếp theo |
| H8 | Thiết kế tối giản, thẩm mỹ | Bố cục thẻ trắng không viền rườm rà, chi tiết JSON của tool mặc định thu gọn một dòng và chỉ mở khi người dùng bấm xem | **(Mức 0)** Mật độ thông tin cân đối | Giữ nguyên |
| H9 | Giúp nhận diện, chẩn đoán và phục hồi lỗi | Lỗi tool hiện trực tiếp màu đỏ ngay dòng bước tương ứng; lỗi micro phân biệt rõ bị chặn quyền với thiếu thiết bị và gợi ý cách khắc phục | **(Mức 0)** Toast tự đóng sau 8 giây hoặc đóng tay ngay | Giữ nguyên |
| H10 | Trợ giúp và tài liệu | Trạng thái rỗng (`chat-empty`, `no-file`) hướng dẫn ngắn gọn cách gõ/nói/dán ảnh và cách chọn vùng sửa ngay tại chỗ | **(Mức 0)** Đủ thông tin cho người mới bắt đầu mà không cần mở trang hướng dẫn riêng | Giữ nguyên |
