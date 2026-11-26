================================================================================
  OFFICE AGENT - HƯỚNG DẪN CÀI ĐẶT & SỬ DỤNG (BẢN PHÂN PHỐI DOCKER HUB)
================================================================================

1. YÊU CẦU HỆ THỐNG
-------------------
- Hệ điều hành: Windows 10 / 11 (64-bit).
- Đã cài đặt và khởi chạy Docker Desktop (bao gồm Docker Compose v2).
- Có Python 3 kèm Tkinter trên Windows để mở hộp thoại chọn thư mục cục bộ
  (nếu máy chưa có, `run.bat` sẽ tự hỗ trợ cài qua `winget`).
- Có kết nối Internet trong lần đầu kéo image (hoặc khi cập nhật bản mới).

2. THÀNH PHẦN TRONG THƯ MỤC RELEASE
-----------------------------------
- run.bat            : Khởi động hệ thống từ các image sẵn có trên máy (tự kéo
                       bản :latest từ Docker Hub nếu chưa có), bật dịch vụ chọn
                       thư mục Windows và TỰ ĐỘNG MỞ TRÌNH DUYỆT tại
                       http://127.0.0.1:3001.
- install.bat        : Kéo toàn bộ image bản mới nhất (:latest) từ Docker Hub
                       về máy (dùng khi muốn cập nhật mới) rồi tự chạy run.bat.
- stop.bat           : Dừng các container và dịch vụ chọn thư mục Windows
                       (giữ nguyên container, image và toàn bộ dữ liệu).
- uninstall.bat      : Gỡ toàn bộ container, network và image của ứng dụng, nhưng
                       CHỪA LẠI NGUYÊN VẸN volume dữ liệu (tệp tài liệu và CSDL).
- docker-compose.yml : Cấu hình chạy 4 container:
                         * minhdz163/ttnm-office-agent-backend:latest
                         * minhdz163/ttnm-office-agent-frontend:latest
                         * minhdz163/ttnm-office-agent-sandbox:latest
                         * postgres:17-alpine
- .env.example       : Mẫu biến môi trường mặc định (tự tạo .env nếu chưa có).
- README.txt         : Tài liệu hướng dẫn này.

3. CHẠY LẦN ĐẦU & CHỌN WORKSPACE TRÊN MÁY
-----------------------------------------
Bước 1: Giải nén toàn bộ thư mục này vào một vị trí trên máy Windows.
Bước 2: Mở Docker Desktop và đợi biểu tượng Docker chuyển sang trạng thái Running.
Bước 3: Nhấp đúp chuột vào `run.bat` (hoặc `install.bat` nếu muốn kéo bản mới nhất):
        - Tự tạo tệp `.env` với mật khẩu CSDL ngẫu nhiên (nếu chưa có).
        - Tự kéo image từ Docker Hub (nếu máy chưa có), khởi chạy 4 container
          và bật dịch vụ cầu nối thư mục Windows.
        - Tự động mở trình duyệt mặc định tới: http://127.0.0.1:3001
Bước 4: Chọn Workspace đầu tiên (bắt buộc):
        - Trên màn hình chào đầu tiên, hộp thoại **Nơi làm việc** xuất hiện
          (không thể bỏ qua khi chưa mở workspace).
        - Bấm **Tạo nơi làm việc mới** -> hộp thoại Windows sẽ hiện ra để bạn
          chọn trực tiếp một thư mục thật trên ổ đĩa Windows (NTFS).
        - Sau khi chọn thư mục, xem/chỉnh quyền hạn agent nếu cần rồi bấm
          **Quay lại workspace** để bắt đầu làm việc.
Bước 5: Cấu hình AI Model:
        - Mặc định ban đầu ứng dụng chạy ở chế độ `mock` (không tốn chi phí).
        - Bấm nút **Cài đặt** (hoặc nút nhà cung cấp ở góc trên bên phải) để
          chọn nhà cung cấp AI (Gemini, OpenAI, Ollama hoặc Custom), nhập API Key
          và chọn Model.

4. VẬN HÀNH HẰNG NGÀY
---------------------
- Khởi động hệ thống     : chạy `run.bat` (mỗi lần bật máy nhớ mở bằng `run.bat`
  để cầu nối chọn thư mục Windows hoạt động cùng Docker).
- Dừng hệ thống tạm thời : chạy `stop.bat`.
- Cập nhật bản mới nhất  : chạy `install.bat` (dữ liệu và cài đặt cũ giữ nguyên).
- Gỡ cài đặt giữ dữ liệu : chạy `uninstall.bat` (chỉ xóa container/network/image,
  vẫn giữ 2 volume `ttnm-office-agent_storage` và `ttnm-office-agent_pgdata`).
  Nếu muốn xóa vĩnh viễn cả dữ liệu, chạy tay trong PowerShell/CMD:
    docker volume rm ttnm-office-agent_storage ttnm-office-agent_pgdata

5. TUỲ CHỈNH CỔNG TRUY CẬP (NẾU TRÙNG CỔNG 3001)
-----------------------------------------------
- Mở file `.env` trong thư mục này bằng Notepad, sửa `APP_PORT=3001` thành cổng
  trống khác (ví dụ `APP_PORT=3005`), lưu lại rồi chạy lại `run.bat`.
- Lưu ý: Không đổi `POSTGRES_PASSWORD` sau khi CSDL đã được khởi tạo lần đầu.

6. XỬ LÝ SỰ CỐ THƯỜNG GẶP
-------------------------
- Lỗi "Docker Desktop chua chay": hãy mở ứng dụng Docker Desktop trước khi chạy
  file .bat.
- Lỗi thiếu Python/Tkinter: cài Python 3 cho Windows từ python.org (giữ tùy
  chọn `tcl/tk and IDLE`) rồi chạy lại `run.bat`.
- Lỗi trùng cổng `127.0.0.1:3001`: đổi `APP_PORT` trong `.env` sang cổng khác.
================================================================================
