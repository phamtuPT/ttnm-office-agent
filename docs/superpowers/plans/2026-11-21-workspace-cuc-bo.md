# Kế hoạch triển khai Workspace cục bộ

> Triển khai Native trong phiên chính với `executing-plans`. Kiểm tra luồng web bằng Playwright MCP và kiểm tra bộ chọn thư mục thật trên Windows.

**Mục tiêu** — Người dùng chọn thư mục trên máy, làm việc với tệp gốc qua agent và giới hạn quyền trên từng tệp.

**Kiến trúc** — React hiển thị workspace và quyền. FastAPI dùng bộ chọn thư mục của Windows và một lớp truy cập tệp giới hạn theo thư mục gốc đã được cấp. Các công cụ Office tiếp tục xử lý bản tạm, qua cùng một điểm kiểm tra khi đọc nguồn hoặc ghi kết quả về tệp gốc.

**Nền tảng** — React, TypeScript, FastAPI, SQLAlchemy, Alembic và Windows 10/11 với ổ NTFS cục bộ.

**Đặc tả** — Phạm vi, luồng sử dụng và bảng quyền trong tài liệu này.

## Phạm vi và luồng sử dụng

1. Từ Trang chủ, người dùng bấm **Mở workspace** rồi chọn thư mục trong hộp thoại Windows. Hủy chọn sẽ quay về Trang chủ. Chọn xong sẽ mở một phiên gắn với workspace, hiển thị tên thư mục và cây tệp có thư mục con. Các phiên của cùng workspace dùng chung bộ quyền.
2. Trong cây tệp, mục **Quyền của agent** có bốn công tắc độc lập. Tệp sẵn có và tên tệp mới đều nhận mặc định cho phép. Dòng **Thêm quyền theo đường dẫn** hỗ trợ đặt trước quyền Tạo cho một tên chưa tồn tại. **Đặt lại mặc định** xóa ngoại lệ của tệp.
3. Mặc định cho phép xóa tệp, đồng thời giữ bước xác nhận thao tác phá hủy hiện có. Hộp thoại ghi tên tương đối của tệp và nêu rõ thao tác sẽ xóa tệp gốc trên máy. Chỉ xóa từng tệp, không xóa thư mục hay khôi phục tệp đã xóa trong bản đầu.
4. Mở lại workspace giữ các ngoại lệ. Khi ứng dụng khởi động lại, người dùng chọn lại thư mục để cấp quyền cho tiến trình mới. Nếu thư mục mất kết nối hoặc bị thay bằng thư mục khác, phiên yêu cầu kết nối lại. Tháo workspace hoặc xóa phiên chat chỉ thay đổi trạng thái trong ứng dụng.
5. Bản đầu cho xem, sửa và tạo `.docx`, `.xlsx`, `.pptx` bằng công cụ hiện có. Công cụ văn bản hỗ trợ `.txt`, `.md`, `.csv`, `.json` UTF-8 có giới hạn kích thước. Các định dạng khác xuất hiện trong cây và có thể xóa nếu được cấp quyền. Tạo tệp trong thư mục con đã tồn tại được hỗ trợ.

| Quyền | Điều kiện kiểm tra khi agent thực thi |
| --- | --- |
| **Xem** | Cho phép đưa tên, metadata và nội dung tệp vào ngữ cảnh, đọc nguồn phụ, xem bản render và dùng phiên bản trước. Khi tắt, agent không thấy tệp trong danh sách, kết quả công cụ hoặc nguồn trích dẫn mới. |
| **Sửa** | Thay đổi tệp đã tồn tại, kể cả sửa theo vùng chọn, Track Changes, hoàn tác và khôi phục phiên bản. Công cụ cần đọc nội dung để sửa phải có cả Xem và Sửa. |
| **Xóa** | Xóa tệp gốc sau khi người dùng xác nhận. Kiểm tra lại quyền và đúng tệp sau thời gian chờ xác nhận. |
| **Tạo** | Tạo tệp tại đường dẫn tương đối chưa tồn tại. Nếu tên đã tồn tại thì trả xung đột. Việc sửa tệp đang tồn tại đi qua quyền Sửa riêng. |

Quyền gắn với đường dẫn tương đối chuẩn hóa vẫn có hiệu lực nếu tên đó được tạo lại. Ngoại lệ trên tệp đang tồn tại cũng gắn với định danh tệp trên ổ để việc đổi tên hoặc di chuyển trong cùng workspace bằng Explorer giữ được giới hạn. Nếu một mục khớp nhiều ngoại lệ, một quyền bị chặn ở bất kỳ ngoại lệ nào sẽ bị chặn. Giao diện hiển thị đường dẫn hiện tại và nguồn của ngoại lệ để người dùng sửa đúng mục. Quyền agent không cản người dùng tự mở tệp trong Explorer. Các thao tác xem và chỉnh sửa trực tiếp trên web dùng cùng lớp giới hạn thư mục, với quyền thao tác của chủ workspace tách khỏi quyền agent.

### Lựa chọn kiến trúc

- **Backend cục bộ với bộ chọn thư mục Windows** — Tái sử dụng WebSocket, công cụ Office và phiên bản hiện tại. Có thể kiểm tra quyền tại nơi đọc và ghi. Chọn hướng này cho bản đầu. [Bộ chọn thư mục Windows](https://learn.microsoft.com/en-us/windows/win32/shell/folder-id)
- **Trình duyệt giữ quyền thư mục** — Phù hợp khi cần kết nối thư mục của người dùng tới giao diện phục vụ từ xa. Cần thêm đường truyền lệnh đọc và ghi giữa trình duyệt và backend cùng cơ chế mất kết nối, đồng thời phụ thuộc hỗ trợ trình duyệt. [Đặc tả File System Access](https://wicg.github.io/file-system-access/#api-showdirectorypicker)

## Ràng buộc chung

- Bật workspace bằng cấu hình riêng khi chạy ứng dụng cục bộ trong phiên Windows tương tác, chỉ nghe loopback. Kiểm tra nguồn UI được phép, phiên trình duyệt cục bộ và khả năng truy cập phiên ở cả REST lẫn WebSocket. API không nhận đường dẫn tuyệt đối từ web. Bộ chọn hệ điều hành là nơi cấp quyền thư mục gốc. Bản Docker và máy chủ dùng chung giữ luồng tải tệp hiện tại.
- Không đăng ký hai workspace có thư mục gốc chồng lấn. Khi chọn lại đúng thư mục, dùng workspace đã có để giữ ngoại lệ. Agent chỉ nhận ID và đường dẫn tương đối, không nhận đường dẫn tuyệt đối, handle, thư mục tạm hoặc kho phiên bản.
- Một lớp truy cập tệp giữ handle thư mục gốc đã xác thực. Mở từng thành phần đường dẫn tương đối với handle thư mục cha, xác thực trước khi đọc, ghi hoặc xóa. Từ chối symlink, junction, reparse point, hard link và các bí danh chưa xác minh được của đường dẫn. So sánh chính sách theo danh tính và tên thực trên hệ thống tệp, kể cả khác biệt chữ hoa/thường. [Mở tệp theo handle thư mục](https://learn.microsoft.com/windows/win32/api/winternl/nf-winternl-ntcreatefile) · [Thông tin số liên kết của tệp](https://learn.microsoft.com/windows/win32/api/winbase/ns-winbase-file_standard_info)
- Giữ xác nhận xóa và kiểm tra vùng chọn hiện tại. Kiểm tra quyền trước khi nạp byte nguồn, sau khi người dùng xác nhận, và trước khi công bố kết quả đọc hoặc ghi. Đổi quyền, tháo workspace và bước ghi cuối được tuần tự hóa. Ngừng lượt đang chạy khi đổi quyền hoặc tháo workspace, đồng thời mở mốc ngữ cảnh mới để kết quả đọc cũ không được gửi lại cho AI trong lượt kế tiếp. Lịch sử người dùng đã xem vẫn hiển thị cho họ.
- Với provider đám mây, tên và nội dung tệp mà agent được phép xem có thể được gửi đến provider khi dùng công cụ. Hiển thị điều này cạnh trạng thái workspace trước lượt đầu tiên. Chỉ đọc theo nhu cầu, không nạp trước toàn bộ cây tệp vào model. Vô hiệu hóa `run_python`, tải tệp và đính kèm từ bên ngoài ở cả API lẫn giao diện của phiên workspace. Các trình xử lý tài liệu chỉ nhận bản tạm đã được cấp quyền và phải vô hiệu hóa truy cập nguồn ngoài của tài liệu.

## Các tình huống cần kiểm chứng sớm

- Một thư mục con bị thay trong lúc tool chạy. Chặng 2 kiểm tra không đọc, sửa hoặc xóa được tệp ngoài gốc.
- Tệp bị đổi tên hoặc truy cập bằng tên phụ. Chặng 2 kiểm tra ngoại lệ không bị mất.
- Quyền bị thu hồi khi agent đang chờ xác nhận hoặc đã đọc ở lượt trước. Chặng 3 kiểm tra thực thi và lịch sử gửi lại cho AI.
- Tệp bị Office khóa hoặc được ứng dụng khác sửa. Chặng 3 kiểm tra nội dung gốc không bị ghi đè.
- Người dùng đóng ứng dụng và mở lại sau khi di chuyển hay thay thư mục gốc. Chặng 1 kiểm tra phải kết nối lại đúng thư mục.

## Các chặng triển khai

### 1. Chọn và lưu workspace

**Tệp chính** — Thêm `backend/app/api/workspaces.py`, `backend/app/workspaces/service.py`, `backend/app/workspaces/windows_fs.py`. Cập nhật `backend/app/main.py`, `backend/app/config.py`, `backend/app/db.py`, `backend/app/api/sessions.py` và thêm migration Alembic tiếp theo.

- [ ] Viết test cho cấu hình tắt, yêu cầu từ origin khác, truy cập phiên người khác, hủy hộp thoại, chọn lại cùng thư mục, gốc chồng lấn và thư mục bị thay. Dùng picker giả trong API test, thư mục tạm thật trong test Windows.
- [ ] Thêm `GET /api/workspaces/capability`, `GET /api/workspaces?cursor=` và `POST /api/workspaces`. Yêu cầu tạo mở picker cục bộ, dùng `workspace_id` tùy chọn khi kết nối lại. Phản hồi gồm `id`, `display_name`, `connected`. Trả `204` khi hủy. `POST /api/sessions` nhận `workspace_id` tùy chọn. Workspace lưu thông tin nhận diện gốc và bộ quyền trong DB, handle chỉ giữ trong tiến trình. Phiên gắn workspace không tự tạo tệp mẫu.
- [ ] Thêm `DELETE /api/workspaces/{workspace_id}/connection` để thu hồi handle. Các thao tác sau đó trả mã `workspace_disconnected` và chỉ dẫn chọn lại thư mục. Kiểm tra hủy, kết nối lại và xóa phiên đều giữ nguyên nội dung trên ổ.

### 2. Cây tệp và bộ quyền

**Tệp chính** — `backend/app/workspaces/service.py`, `backend/app/workspaces/windows_fs.py`, thêm `backend/app/workspaces/policy.py`, cập nhật `backend/app/api/workspaces.py`.

- [ ] Viết test cho mặc định đủ bốn quyền, ngoại lệ tồn tại qua restart, đường dẫn tương đối trong thư mục con, đặt trước quyền Tạo, đổi tên ngoài ứng dụng, hai tệp trùng tên ở hai thư mục, tệp bị xóa rồi tạo lại. Thêm test với chữ hoa/thường, tên bí danh và liên kết ngoài workspace.
- [ ] Thêm `GET /api/workspaces/{workspace_id}/entries?directory=&cursor=` để duyệt từng thư mục. Mục tệp trả `id`, `relative_path`, `kind`, `permissions`, `rule_paths` và `revision` khi có thể xác định. Thêm `GET /api/workspaces/{workspace_id}/file-rules?cursor=` để thấy ngoại lệ kể cả khi tệp chưa tồn tại. Thêm `PUT /api/workspaces/{workspace_id}/file-rules` với `relative_path` và `denied` là danh sách quyền bị chặn. Danh sách rỗng đặt lại mặc định cho ngoại lệ đó. Yêu cầu chỉ dành cho chủ workspace.
- [ ] Tập trung kiểm tra trong `WorkspaceAccess` với các phương thức `list_entries`, `read`, `replace`, `create`, `delete`. Mỗi thao tác với nội dung nhận đường dẫn tương đối và danh tính người gọi. `replace` và `delete` nhận revision hoặc định danh từ lúc người dùng hoặc công cụ mở tệp. Trả lỗi tiếng Việt kèm mã ổn định như `permission_denied`, `invalid_workspace_path`, `file_changed` và `file_locked`. Kiểm tra điểm ghi vẫn từ chối khi thư mục trung gian hoặc tệp thay đổi sau bước liệt kê.

### 3. Nối công cụ và luồng tệp hiện có

**Tệp chính** — `backend/app/tools/executor.py`, `backend/app/tools/session_files.py`, `backend/app/tools/system.py`, `backend/app/agent/loop.py`, `backend/app/api/ws.py`, `backend/app/api/files.py` và `backend/app/versioning/store.py`. Thêm công cụ đọc, ghi văn bản UTF-8 và xóa tệp workspace.

- [ ] Viết test với provider giả cho đủ bốn quyền. Gọi trực tiếp tool để kiểm tra trường hợp model vẫn gọi tool đã ẩn, đọc tệp thứ hai qua Word/PPTX, so sánh phiên bản và thu hồi quyền giữa lúc chờ xác nhận. Kiểm tra kết quả từ lượt cũ không được gửi lại cho provider sau khi thu hồi Xem.
- [ ] Dùng `WorkspaceAccess` cho tất cả đường vào workspace gồm liệt kê và đọc qua hội thoại, nguồn phụ, render, tải nội dung, liên kết nguồn, lệnh nhanh, duyệt đề xuất, ghi ô và lịch sử. Cho công cụ nhận đường dẫn tương đối để phân biệt tệp trùng tên. Vẫn dùng file ID cho giao diện, phiên bản và trích dẫn. Rà cả các tool đụng nhiều tệp hoặc gọi kho phiên bản trực tiếp. Tiếp tục dùng kho hiện tại khi phiên không có workspace.
- [ ] Chỉ công bố `file.changed` sau khi ghi thành công vào tệp gốc và `file.deleted` sau khi xóa thành công. Kiểm tra revision dưới khóa trước khi ghi. Yêu cầu cơ chế xuất bản an toàn trên NTFS cho cả sửa và tạo mới, có điều kiện không ghi đè khi tạo. Chốt primitive và kiểm chứng bằng thư mục tạm trước khi nối Office. Khi không thể giữ điều kiện revision qua bước ghi cuối, báo xung đột. Không dùng nhánh ghi đè bằng copy của kho phiên hiện tại cho tệp gốc. Ghi bản ghi thao tác đang chờ trước bước xuất bản để đối soát bằng revision khi cập nhật DB thất bại. Khi khởi động lại, chỉ báo đã đồng bộ sau khi đối chiếu được với tệp gốc.
- [ ] Kiểm tra tài liệu đang mở trong Word hoặc Excel, thay đổi đồng thời từ Explorer, lỗi ghi giữa chừng, hai yêu cầu tạo cùng tên, từ chối xóa và xóa sau lần thay tệp. Xác nhận tệp đích ngoài workspace và tệp bị khóa không đổi. Chạy lại các test Office và API hiện có.

### 4. Giao diện và nghiệm thu

**Tệp chính** — `frontend/src/pages/HomePage.tsx`, `frontend/src/pages/WorkspacePage.tsx`, `frontend/src/api.ts`, `frontend/src/types.ts`, `frontend/src/useChatSocket.ts`, `frontend/src/styles.css`, thêm `frontend/src/components/WorkspaceFiles.tsx`. Cập nhật `frontend/e2e/app.spec.ts`, `docs/API.md` và `README.md`.

- [ ] Thêm **Mở workspace** ở Trang chủ, mở lại workspace gần đây, hiển thị trạng thái kết nối và cây tệp. Tích hợp bảng bốn quyền với thông báo lỗi, nút đặt lại mặc định và trạng thái quyền vừa lưu. Bản chạy chế độ máy chủ vẫn mở phiên tải tệp như hiện tại.
- [ ] Dùng Playwright MCP để kiểm tra cây tệp, bảng quyền, tác động của thu hồi quyền, xác nhận xóa và cập nhật sau thao tác agent. Dùng picker kiểm thử với thư mục tạm, sau đó thử tay qua hộp thoại Windows thật và đối chiếu kết quả trong Explorer.
- [ ] Nghiệm thu với workspace tạm có tệp Word đầy đủ quyền, Excel chỉ xem, Markdown ẩn khỏi agent và một tên mới bị cấm tạo. Agent sửa Word gốc, đọc Excel nhưng không sửa, không thấy Markdown, bị từ chối với tên bị chặn, tạo được tên khác trong thư mục con và chỉ xóa tệp người dùng đã xác nhận. Một tệp mốc nằm ngoài thư mục giữ nguyên suốt kịch bản. Kiểm tra mở lại workspace giữ quyền và phiên cũ vẫn tải tệp bình thường.

## Lệnh kiểm chứng khi triển khai

- Chạy test backend từ `backend` bằng `./.venv/Scripts/python.exe -m pytest tests/test_workspaces.py tests/test_api.py tests/test_agent.py`. Thêm test hệ thống tệp Windows trong `tests/test_workspaces.py` và chạy trước khi nối giao diện.
- Tại `frontend`, chạy `npm run build` và `npx playwright test e2e/app.spec.ts -g workspace`. Bài chạy Playwright kiểm tra luồng ứng dụng. Bước nghiệm thu Windows xác nhận thao tác trên thư mục thật.

## Kết quả triển khai

- Workspace dùng handle Windows khóa ghi và đổi tên trong khi sửa tệp đã tồn tại. Tệp mới được xuất bản nguyên tử với điều kiện tên chưa tồn tại. Tệp đã tồn tại được ghi trên handle đã kiểm tra và lưu bản cũ trước khi ghi. Lỗi ghi thông thường khôi phục ngay bản cũ. Nếu tiến trình bị tắt đột ngột giữa lúc ghi, chủ workspace có thể dùng bản lưu trong **Lịch sử** để khôi phục.
- WebSocket phát `workspace.changed` sau khi ghi hoặc xóa xong. Workspace có lịch sử và khôi phục riêng theo từng tệp. Các hoạt động xử lý gốc, quyền và trích dẫn đã được kiểm tra trên NTFS với thư mục tạm. Playwright MCP kiểm tra bảng quyền và kết quả từ WebSocket với bộ chọn thư mục giả lập.
