# Lập luận thiết kế giao diện (Design Rationale)

Tài liệu giải thích lý do lựa chọn các phương án thị giác và tương tác được hiện thực trong `docs/DESIGN.md` và `frontend/src/styles.css`.

## 1. Khung cửa sổ ứng dụng có dải tab liền khối

Người dùng văn phòng thường xử lý đồng thời nhiều tệp liên quan (ví dụ đọc bảng số liệu Excel để viết báo cáo Word và tạo slide tổng kết). Thay vì bắt mở nhiều cửa sổ trình duyệt rời rạc, thanh trên cùng tích hợp dải tab phiên gắn liền mặt phẳng nội dung (`.wtab.on` nối màu trực tiếp xuống `.surface`). Giới hạn tối đa 6 tab lưu trong `localStorage` giữ cho thanh điều hướng không bị tràn chữ.

## 2. Phân lớp bằng sắc độ nền thay vì kẻ viền dày

Giao diện hiển thị cùng lúc hội thoại Markdown, nhật ký kỹ thuật, bảng số liệu và biểu đồ. Nếu mọi khối đều dùng viền đậm sẽ gây nhiễu thị giác với đường kẻ của chính lưới Excel. Hệ thống dùng 3 lớp nền (`--canvas` → `--surface` → `--card`) để tách vùng tự nhiên; đường kẻ `1px` chỉ dành cho lưới dữ liệu và ô nhập liệu.

## 3. Hệ màu ngữ nghĩa và bảng màu biểu đồ an toàn mù màu

- **Màu định danh loại tệp cố định:** Xanh lá (`--green`) cho Excel, xanh biển (`--blue`) cho Word và hành động chính, cam (`--orange`) cho PowerPoint và vùng dữ liệu vừa thay đổi, đỏ (`--red`) cho lỗi và thao tác xoá.
- **Biểu đồ Okabe–Ito:** Cả biểu đồ SVG xem trước (`ChartView.tsx`) lẫn biểu đồ gốc xuất ra tệp Office dùng chung bảng màu Okabe–Ito để người dùng khiếm thị màu đỏ–lục vẫn phân biệt được các chuỗi dữ liệu và thấy màu nhất quán khi tải tệp về mở trong Excel.

## 4. Tự lưu trữ phông chữ và công thức toán

Phông `Inter Tight Variable` và `KaTeX` được đóng gói cục bộ trong gói ứng dụng thay vì tải từ CDN bên ngoài. Cách này đảm bảo hai yêu cầu cùng lúc: hiển thị đầy đủ dấu tiếng Việt + ký hiệu toán học ngay cả khi chạy chế độ cục bộ (`Ollama` offline) và không làm rò rỉ địa chỉ IP của người dùng khi làm việc với tài liệu nội bộ.

## 5. Phân biệt "Ô neo" và "Vùng giới hạn sửa"

Trong bảng tính, thói quen tự nhiên của người dùng là bấm vào một ô để xem công thức trên thanh công thức. Nếu mọi cú nhấp đơn đều bị hiểu là "chỉ cho phép AI sửa đúng 1 ô đó", các yêu cầu như *"thêm cột tổng cộng"* sẽ liên tục bị từ chối. Do đó `isAnchor()` quy ước: chọn **1 ô đơn lẻ** chỉ là vị trí con trỏ gợi ý, còn kéo chọn **từ 2 ô trở lên** (hoặc chọn đoạn Word / slide cụ thể) mới kích hoạt khoá giới hạn vùng sửa.
