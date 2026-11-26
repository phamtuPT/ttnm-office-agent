================================================================================
  OFFICE AGENT - HƯỚNG DẪN CÀI ĐẶT & SỬ DỤNG (BẢN PHÂN PHỐI DOCKER HUB)
================================================================================

1. YÊU CẦU HỆ THỐNG
-------------------
- Hệ điều hành: Windows 10 / 11 (64-bit).
- Đã cài đặt và khởi chạy Docker Desktop (bao gồm Docker Compose v2).
- Có kết nối Internet trong lần đầu kéo image (hoặc khi cập nhật bản mới).

2. THÀNH PHẦN TRONG THƯ MỤC RELEASE
-----------------------------------
- install.bat        : Kéo các image phiên bản mới nhất (:latest) từ Docker Hub
                       về máy và khởi động toàn bộ container. Dùng cho cài đặt
                       lần đầu hoặc khi muốn cập nhật phiên bản mới.
- run.bat            : Khởi động hệ thống từ các image sẵn có trên máy; nếu thiếu
                       image nào sẽ tự động kéo bản :latest từ Docker Hub về.
- stop.bat           : Dừng các container đang chạy (giữ nguyên container, image
                       và toàn bộ dữ liệu).
- uninstall.bat      : Gỡ toàn bộ container, network và image của ứng dụng, nhưng
                       CHỪA LẠI NGUYÊN VẸN volume dữ liệu (tệp tài liệu và CSDL).
- docker-compose.yml : Cấu hình chạy 4 container:
                         * minhdz163/ttnm-office-agent-backend:latest
                         * minhdz163/ttnm-office-agent-frontend:latest
                         * minhdz163/ttnm-office-agent-sandbox:latest
                         * postgres:17-alpine
- .env.example       : Mẫu biến môi trường mặc định (tự tạo .env nếu chưa có).
- README.txt         : Tài liệu hướng dẫn này.

3. CÀI ĐẶT VÀ CHẠY LẦN ĐẦU
--------------------------
Bước 1: Mở Docker Desktop và đợi biểu tượng Docker chuyển sang trạng thái Running.
Bước 2: Nhấp đúp chuột vào file `install.bat`.
        - Script sẽ tự tạo file `.env` (nếu chưa có) từ `.env.example`.
        - Kéo toàn bộ image mới nhất từ Docker Hub.
        - Khởi chạy 4 container (db, backend, sandbox, frontend).
Bước 3: Mở trình duyệt (Chrome / Edge) và truy cập:
        http://127.0.0.1:3001
Bước 4: Cấu hình AI Model:
        - Mặc định ban đầu ứng dụng chạy ở chế độ `mock` (không tốn chi phí) để
          kiểm tra giao diện nhanh.
        - Bấm biểu tượng Cài đặt (bánh răng) trên góc phải thanh công cụ để chọn
          nhà cung cấp AI (Gemini, OpenAI, Ollama hoặc Custom OpenAI-compatible),
          nhập API Key, chọn Model và bật/tắt tính năng ẩn danh PII.

4. VẬN HÀNH HẰNG NGÀY
---------------------
- Khởi động lại hệ thống: chạy `run.bat` (nhanh, dùng image có sẵn trên máy;
  nếu máy chưa có image nào thì tự kéo từ Docker Hub).
- Dừng hệ thống tạm thời : chạy `stop.bat`.
- Cập nhật bản mới nhất  : chạy `install.bat` (dữ liệu và cài đặt cũ giữ nguyên).
- Gỡ cài đặt giữ dữ liệu : chạy `uninstall.bat` (chỉ xóa container/network/image,
  vẫn giữ 2 volume `ttnm-office-agent_storage` và `ttnm-office-agent_pgdata`).
  Nếu muốn xóa vĩnh viễn cả dữ liệu, chạy tay trong PowerShell/CMD:
    docker volume rm ttnm-office-agent_storage ttnm-office-agent_pgdata

5. TUỲ CHỈNH CỔNG TRUY CẬP (NẾU TRÙNG CỔNG 3001)
-----------------------------------------------
- Mở file `.env` trong thư mục này bằng Notepad, sửa `APP_PORT=3001` thành cổng
  trống khác (ví dụ `APP_PORT=3005`), lưu lại rồi chạy `run.bat`.
- Lưu ý: Không đổi `POSTGRES_PASSWORD` sau khi CSDL đã được khởi tạo lần đầu,
  vì mật khẩu chỉ áp dụng lúc Postgres tạo volume mới.

6. XỬ LÝ SỰ CỐ THƯỜNG GẶP
-------------------------
- Lỗi "Docker Desktop chua chay": hãy mở ứng dụng Docker Desktop trước khi chạy
  file .bat.
- Trang web báo "502 Bad Gateway" ngay khi vừa khởi động: đợi 5–10 giây để
  `backend` khởi tạo CSDL hoàn tất rồi tải lại trang (F5).
- Lỗi trùng cổng `127.0.0.1:3001`: đổi `APP_PORT` trong `.env` sang cổng khác.
================================================================================
