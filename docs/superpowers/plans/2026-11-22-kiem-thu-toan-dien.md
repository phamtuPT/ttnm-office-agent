# Kế hoạch kiểm thử toàn diện Office AI Agent

Kiểm thử ứng dụng React và FastAPI theo hai luồng sử dụng hiện có. Luồng Native làm việc với tệp gốc trong workspace trên Windows. Luồng triển khai dùng chung làm việc với tệp tải lên phiên. Khi triển khai kế hoạch, thực hiện theo từng đợt trong phiên chính.

## 1. Môi trường và dữ liệu

| Môi trường | Cấu hình | Mục đích |
| --- | --- | --- |
| Kiểm thử tự động | SQLite tạm, provider mock, pytest, Vitest và Playwright | Kiểm tra kết quả xác định được, lỗi từ dịch vụ và hồi quy UI |
| Native | Windows tương tác, thư mục thử nghiệm trên NTFS, backend loopback với `LOCAL_WORKSPACE_ENABLED=true`, origin khớp giao diện | Kiểm tra quyền, tệp gốc, thao tác chọn thư mục Windows, lưu và mở lại |
| Triển khai dùng chung | Docker, PostgreSQL riêng, bật xác thực trong đợt kiểm tra phân quyền | Kiểm tra tệp tải lên, migration, phiên đăng nhập, tải lại và khởi động lại dịch vụ |
| Tích hợp tùy chọn | Có và thiếu LibreOffice, sandbox Python, cấu hình provider thực cần nghiệm thu | Kiểm tra ảnh slide, suy giảm chức năng, phân tích và luồng nhận dạng thật |
| Trình duyệt và thiết bị | Edge trên Windows làm mốc, Chrome kiểm tra chéo, 1366 × 768 và 390 × 844, bàn phím, chuột và mic thật | Kiểm tra khả năng thao tác và bố cục ở hai cỡ màn hình |

- Mỗi ca ghi hoặc xóa dùng bản sao riêng. Bộ dữ liệu gồm ba tệp Office trống, ba tệp có nội dung và định dạng, tệp cũ `.doc`, `.xls`, `.ppt`, tệp hỏng, tệp vượt giới hạn, tên có dấu và thư mục nhiều cấp. Dùng thêm hai workspace cùng chủ và hai tài khoản thử độc lập.
- Với PowerPoint, chuẩn bị mẫu 16:9 có slide tiêu đề, bảng, biểu đồ, ảnh và ghi chú. Với Excel, dùng nhiều sheet, số 0 ở đầu trong ô kiểu Text, công thức và dữ liệu tại hàng/cột xa. Với Word, dùng đoạn định dạng hỗn hợp, bảng, ảnh, công thức và đề xuất đang chờ duyệt.
- Dùng ảnh, âm thanh, PII và bảng biểu tổng hợp. Chỉ chạy provider thật khi có khóa thử nghiệm được cấp và ngân sách thử. Ghi tên model thực tế do danh mục provider trả về, phiên bản môi trường và cấu hình thử. Giữ khóa, token và nội dung riêng tư ngoài báo cáo.
- Playwright tự động dùng thư mục tạm và kết quả chọn thư mục đã kiểm soát khi cần. Kiểm tra chọn, hủy, đổi thư mục và kết nối lại bằng hộp thoại Windows thật ở đợt Native.
- Đối chiếu tệp đầu ra bằng cả giao diện và thư viện Office tương ứng. Lấy hash cho tệp phải giữ nguyên và xác nhận giá trị, công thức, đoạn, slide hoặc metadata ở phần được phép thay đổi. Mở mẫu cuối bằng Office hoặc LibreOffice để phát hiện tệp cần sửa chữa khi mở.

## 2. Ma trận chức năng

**P0** chặn phát hành vì liên quan đến quyền, dữ liệu hoặc luồng làm việc chính. **P1** là chức năng quan trọng và các nhánh lỗi của chúng. **P2** là chất lượng hiển thị, tương thích và đo lường.

| Mã | Ưu tiên | Thao tác cần kiểm tra | Kết quả cần xác nhận |
| --- | --- | --- | --- |
| WS-01 | P0 | Khởi động lần đầu, dùng `+` tạo nơi làm việc, hủy picker, chọn thư mục con, mở nơi đã lưu, chuyển tab, đóng hết tab, mở lại sau khi khởi động backend | Đúng thư mục, đúng phiên đang hoạt động, trạng thái kết nối rõ ràng. Danh sách nơi làm việc ẩn mục đang mở. Hủy picker hoặc đóng tab giữ nguyên tệp trên đĩa |
| WS-02 | P0 | Bật/tắt Xem, Sửa, Xóa, Tạo tại gốc, thư mục cha, thư mục con và tệp. Thử hai phiên cùng workspace, hai workspace khác nhau và đổi tên tệp có ngoại lệ | Quyền bị chặn ở cha được kế thừa. Tệp chỉ hiện quyền Xem, Sửa, Xóa. Agent thực thi đúng quyền ở backend. Chỉnh tay của chủ workspace tuân theo giới hạn thư mục của ứng dụng |
| WS-03 | P0 | Thử truy cập từ cấu hình web không có quyền workspace, từ tài khoản khác và dùng cây thử có liên kết NTFS, thư mục đổi vị trí hoặc tệp bị khóa. Kiểm tra lọc định dạng | Backend từ chối truy cập sai phạm vi. Tệp ngoài workspace giữ nguyên. Đuôi Office cũ xuất hiện theo quy tắc hiện hành, công cụ sửa nội dung xử lý ba định dạng hiện đại |
| WS-04 | P0 | Yêu cầu xóa tệp thử, hủy hoặc xác nhận. Trong lượt khác, đổi quyền hoặc thay đối tượng kiểm thử trong lúc chờ xác nhận | Có bước xác nhận ghi đúng tên tệp. Hủy và từ chối giữ nguyên tệp. Backend kiểm tra lại quyền và đúng đối tượng trước khi xóa |
| FILE-01 | P0 | Tạo bản nháp Word/Excel/PowerPoint, sửa nội dung, kiểm tra thư mục gốc, lưu bằng nút hoặc Ctrl+S, chọn thư mục con, hủy và thử trùng tên | Tệp chỉ xuất hiện trong workspace sau khi người dùng lưu. Hủy hoặc lỗi giữ bản nháp và nội dung. Trùng tên trả lỗi và giữ nguyên tệp đích. Mở lại đúng nội dung vừa lưu |
| FILE-02 | P0 | Nhấp đúp hoặc F2 đổi tên, thử tên tiếng Việt, tên trùng và Esc. Với tab đóng, thử Lưu, Không lưu và Hủy trên cả bản nháp và tệp đã lưu | Giữ đuôi và thư mục, không ghi đè tệp trùng, tab cùng tệp phản ánh tên mới. Đóng tab tệp đã lưu chỉ đóng tab. Bản nháp xử lý đúng theo lựa chọn |
| FILE-03 | P0 | Tải lên trong luồng dùng chung, kéo thả trong workspace, mở nhiều tệp, mở lại phiên, kiểm tra ảnh thu nhỏ và tải về nơi chức năng có hỗ trợ. Dùng tệp hỏng, sai đuôi, quá hạn mức hoặc chứa macro | Chỉ tệp hợp lệ vào đúng phiên hoặc workspace. Lỗi có thông báo, tệp hỏng không thay tệp gốc. Phiên nhớ tab và tệp đang mở theo luồng hỗ trợ |
| FILE-04 | P0 | Sửa tay và sửa bằng AI, hoàn tác, làm lại, mở lịch sử, khôi phục, sửa tiếp sau hoàn tác, thay tệp từ ứng dụng khác giữa hai lần ghi | Bản lưu phù hợp từng thao tác. Hoàn tác tác vụ nhiều tệp được kiểm tra ở luồng hỗ trợ. Từ chối phiên bản cũ và giữ nội dung đã lưu. Lỗi khi ghi không để lại tệp dở dang |
| DOC-01 | P0 | Gõ Unicode, xuống dòng, nối đoạn bằng Backspace ở đầu đoạn, chọn font/cỡ/căn/lề, Ctrl+B và Ctrl+I, lưu và mở lại | Con trỏ về đúng chỗ nối. Định dạng phần được hỗ trợ và đoạn khác được giữ. Đoạn có cấu trúc phức tạp giữ nguyên nếu thao tác không hỗ trợ. Trang soạn thảo không hiện viền ô nhập hay chữ gợi ý cũ |
| DOC-02 | P1 | Dùng AI tạo đoạn, bảng, ảnh, công thức, nhận xét, tìm-thay, dịch giữ số liệu và sao chép phong cách. Duyệt/chấp nhận/từ chối từng đề xuất ở chế độ hỗ trợ | Kiểm tra cấu trúc DOCX thực tế và số liệu gốc. Các đề xuất khác còn nguyên khi duyệt một đề xuất. Phiên bản cũ vẫn có thể khôi phục |
| XLS-01 | P0 | Sửa ô bằng chuột và bàn phím, Enter/Tab/Esc/Delete, dán vùng, gõ tiếng Việt, nhập số kiểu Text, công thức và Ctrl+B/Ctrl+I | Phím đi đúng ô. Giá trị và công thức được lưu đúng kiểu. Lỗi ghi không mất dữ liệu đang nhập. Vùng khác và định dạng liên quan không đổi ngoài thao tác mong đợi |
| XLS-02 | P0 | Kéo chọn xuôi/ngược, kéo ra mép lưới, giữ Shift chọn vùng, bấm bỏ chọn, thử một ô và vùng nhiều ô. Gửi yêu cầu sửa giới hạn vùng | Sau khi thả chuột có viền ngoài và đủ đường kẻ ngang/dọc bên trong. Chip chỉ hiện tọa độ chuẩn như `B1:D7`. Một ô là điểm neo, vùng nhiều ô là giới hạn ghi. Xác nhận phạm vi bằng cả payload và tệp đã lưu |
| XLS-03 | P1 | Tạo nhiều sheet, công thức liên sheet, định dạng có điều kiện, sắp xếp/lọc và biểu đồ. Thử công thức lỗi, vùng dán lớn và sheet được bảo vệ | Thanh công thức và giá trị hiển thị đúng. XLSX giữ được biểu đồ và các cấu trúc Office gốc. Các thao tác bị từ chối có thông báo rõ và giữ dữ liệu |
| PPT-01 | P0 | Mở slide mặc định, bấm slide trong danh sách, đổi bằng Previous/Next rồi gửi yêu cầu. Bấm `+` khi có một hoặc nhiều slide, lưu bản nháp đang ở slide mới rồi gửi | Slide đang mở là ngữ cảnh mặc định. Request chứa đúng chỉ số slide và tệp. Nút `+` ở dưới danh sách, thêm vào cuối và mở slide mới. Sau khi lưu, scope slide hiện tại được giữ |
| PPT-02 | P1 | Sửa hộp chữ và font, dùng mẫu/theme, hình khối, bảng, biểu đồ, ghi chú và công thức. Kiểm tra bố cục với slide cài lỗi và slide sạch, chạy có/thiếu LibreOffice | PPTX mở lại đúng nội dung và thứ tự. Ảnh render tương ứng đúng slide. Khi thiếu LibreOffice, dàn ý hoặc trình sửa nội dung vẫn sử dụng được theo định dạng hỗ trợ |
| CHAT-01 | P0 | Gõ câu hỏi, Enter/Shift+Enter, gọi công cụ, quan sát kết quả stream, dừng, thử lỗi công cụ, mất mạng và kết nối lại | Thứ tự tin và trạng thái chờ đúng, bản nháp được giữ, tránh gửi trùng lượt. Dừng và lỗi có trạng thái cuối rõ ràng. Phiên mở lại hiển thị hội thoại của nó |
| CHAT-02 | P0 | Dùng lệnh nhanh, đổi tệp/vùng sau khi chuẩn bị lệnh, bấm nguồn để mở đúng đoạn hoặc ô, tải lại phiên rồi mở nguồn, thử nguồn thuộc revision cũ | Lệnh cũ không sửa sai vùng. Nguồn hợp lệ mở đúng đoạn, sheet và ô. Khi bản nguồn không còn khả dụng, app báo rõ thay vì đánh dấu một vị trí khác |
| MEDIA-01 | P1 | Chọn qua hộp thoại hoặc dán ảnh, nhiều ảnh, bỏ ảnh, sai định dạng/quá hạn mức. Thu mic khi cấp/từ chối quyền, ngắt dịch vụ Web Speech, thử ghi âm dự phòng. Thử trên bản nháp chưa lưu | Preview đúng ảnh. Lỗi hiện gần ô soạn. Lưu tệp giữ ảnh và bản chép lời, rồi có thể gửi. Bản chép lời cho phép sửa trước khi gửi. Tắt mic hoặc chuyển phiên kết thúc thu âm |
| AI-01 | P1 | Gemini, OpenAI, Ollama và Custom. Lấy model bằng cấu hình chưa lưu, chọn model chính/phụ, tùy chỉnh tên/Base URL, đổi provider giữa phiên. Mô phỏng sai khóa, lỗi dịch vụ, timeout và giới hạn lượt | Danh sách chỉ phản ánh cấu hình đang kiểm tra. Lấy danh sách không tự lưu. Khóa không xuất hiện trong phản hồi hoặc log. Lỗi provider hiện rõ và phiên có thể tiếp tục |
| AI-02 | P1 | Import `SKILL.md`, lỗi metadata, trùng tên, bật/tắt và xóa. Dùng `/` lọc, chọn bằng bàn phím/chạm, bỏ lựa chọn. Thử AI tự chọn qua tên/mô tả và lựa chọn thủ công cùng một yêu cầu | Menu lấy đúng skill đã bật. Gửi lựa chọn thủ công sử dụng skill đó. Tự chọn chỉ áp dụng skill hợp lệ. Dấu `/` mở menu mà không được gửi như yêu cầu khi menu đang mở |
| USER-01 | P0 | Chế độ một người dùng, đăng ký/đăng nhập/đăng xuất, phiên hết hạn, REST và WebSocket với hai tài khoản. Kiểm tra quyền đối với ảnh đính kèm, nguồn, phiên, tệp và workspace | Tài nguyên chỉ khả dụng đúng chủ theo cấu hình. Khi hết phiên, giao diện trở về trạng thái đăng nhập phù hợp. Không dùng khóa hoặc tệp thật để kiểm tra |
| UI-01 | P1 | Trang chủ, lọc và sắp xếp phiên, thanh tab dài, chuyển pane trên mobile. Việt/Anh, sáng/tối/hệ thống, tùy màu/font, tùy phong cách phản hồi, tải lại trang | Nội dung, tên nút và trạng thái theo đúng ngôn ngữ. Tab và danh sách dài có thể cuộn tới cuối. Cài đặt lưu đúng. Nút **Back to workspace** thẳng cột **Permissions** và điều hướng về đúng workspace |
| UI-02 | P2 | Chỉ dùng bàn phím để mở/đóng modal, chọn skill, điều hướng lưới và slide. Kiểm tra focus, nhãn đọc màn hình, màu nhấn, responsive và lỗi dài | Thứ tự focus hợp lý, Esc đóng đúng lớp, điều khiển icon có nhãn. Chat, nút lưu và vùng nhập đều thao tác được trên màn hình hẹp |
| SUS-01 | P1 | Mở phiếu, thử gửi thiếu câu, gửi đủ 10 câu với mẫu điểm đã biết, xem tổng hợp và tải CSV nếu quyền cho phép | Điểm từng phiếu và tổng hợp khớp mẫu. Thiếu câu không ghi phiếu. CSV khớp dữ liệu tổng hợp, xử lý đúng tiếng Việt |
| OPS-01 | P0 | Khởi tạo DB mới, nâng cấp bản sao DB cũ, khởi động lại backend, kiểm tra Docker, SQLite và PostgreSQL | Migration giữ phiên, lịch sử, thiết lập và liên kết workspace. Dữ liệu tồn tại qua restart. Workspace Native chỉ khả dụng trong cấu hình hỗ trợ |
| OPS-02 | P1 | Bật/tắt che PII, dùng sandbox với dữ liệu thử có quyền đọc, chạy khi thiếu dịch vụ. Quan sát log, có lỗi trong lúc xử lý tool | Khi bật, dữ liệu mẫu nhạy cảm được che khi đi vào model theo quy tắc hiện có. Sandbox nhận đúng đầu vào được phép, xử lý giới hạn thời gian và báo lỗi rõ. Các tính năng phụ thiếu dịch vụ suy giảm theo thiết kế |
| PERF-01 | P2 | Mở workspace có nhiều mục, tệp gần giới hạn, nhiều tab, workbook nhiều sheet, deck nhiều slide và hội thoại dài. Đo lần mở đầu và lần mở lại | Ghi thời gian sẵn sàng, thời gian phản hồi và độ trễ thao tác. Danh sách cuộn đến cuối, UI vẫn phản hồi khi tải và không xuất hiện lỗi dữ liệu khi chuyển tab nhanh |

## 3. Thứ tự chạy và bảo trì bộ test

### Đợt 1 — Xác lập mốc hồi quy

- [ ] Ghi mã commit hoặc trạng thái worktree, phiên bản môi trường, provider mock và kết quả ban đầu. Ghi từng ca fail/skip theo nguyên nhân để phân biệt lỗi có sẵn với lỗi mới.
- [ ] Chạy pytest, Vitest, build và Playwright hiện có. Lưu trace Playwright và báo cáo coverage cho lượt nghiệm thu.

PowerShell, chạy từ gốc repo với các phụ thuộc đã cài:

```powershell
Push-Location backend
& ./.venv/Scripts/python.exe -m pytest --cov=app --cov-report=term-missing
Pop-Location

Push-Location frontend
npm test
npm run build
npm run e2e
Pop-Location
```

Chạy lại pytest với `TEST_DATABASE_URL` trỏ đến PostgreSQL thử nghiệm. Fixtures tạo và dọn DB riêng cho lượt chạy. Ghi rõ ca Native cần Windows, NTFS hoặc cần dịch vụ bổ sung. Chạy migration trên bản sao dữ liệu cũ trong môi trường riêng.

### Đợt 2 — Workspace thật và editor

- [ ] Chạy WS-01 đến WS-04 bằng backend Native và thư mục tạm. Chạy `backend/tests/test_workspaces.py` cho kiểm tra quyền, khóa tệp, nhận diện tệp và rollback. Kiểm tra picker thật và có bằng chứng riêng cho phần này.
- [ ] Chạy FILE-01 đến FILE-04, DOC-01, XLS-01, XLS-02, PPT-01 qua Playwright. Ưu tiên bổ sung test hồi quy lặp lại được cho luồng gộp **tạo bản nháp → sửa/chọn vùng hoặc slide → lưu → gửi → mở lại**.
- [ ] Với mỗi ca ghi, kiểm tra giá trị trên trình duyệt, payload API/WebSocket nếu có, và tệp đầu ra mở lại từ đĩa. Chụp ảnh so sánh đường lưới và viền ngoài ở XLS-02 để xác nhận cả kết quả hiển thị.

### Đợt 3 — Tích hợp, giao diện và lỗi dịch vụ

- [ ] Chạy nhóm API, quyền truy cập, hội thoại, media và cài đặt. Dùng provider giả để tạo các phản hồi xác định, sau đó kiểm tra kết nối thật bằng dữ liệu tổng hợp và khóa thử.
- [ ] Chạy các ca Word/Excel/PPTX nâng cao và đối chiếu cấu trúc tệp. Thử rollback, ngắt WebSocket, xung đột revision, quyền đổi trong lúc chờ xác nhận và lỗi thiết bị.
- [ ] Chạy chéo Edge/Chrome, bàn phím, màn hình hẹp và mic thật. Sau khi kiểm tra điểm SUS bằng dữ liệu giả, cho người tham gia thực hiện cùng một kịch bản gồm mở workspace, tạo và lưu bản nháp, giao việc trên vùng Excel, kiểm tra kết quả và hoàn tác. Ghi mức hoàn thành, lỗi thao tác, thời gian, bước cần trợ giúp và điểm SUS.

### Đợt 4 — Đánh giá AI và nghiệm thu

- [ ] Dùng các tập hiện có trong `backend/eval/` để đánh giá nhiệm vụ Office, OCR, WER và phát hiện lỗi bố cục. Ghi riêng số ca không chạy được vì thiếu sandbox, thiết bị hoặc provider.
- [ ] Đo thời gian đến phản hồi đầu tiên, thời gian hoàn thành, số bước và tỷ lệ hoàn thành. So sánh trung bình theo mục tiêu hiện có và ghi thêm trung vị/p90 để thấy các lượt chậm. Với bộ ảnh và giọng tổng hợp, bổ sung mẫu thực đã được phép sử dụng ở đợt nghiệm thu.
- [ ] Chạy lại các ca từng fail, toàn bộ P0 và smoke test của cấu hình demo ngay trước phát hành.

| Vị trí trong repo | Công việc dự kiến |
| --- | --- |
| `backend/tests/test_workspaces.py`, `backend/tests/test_api.py` | Bổ sung ca biên thiếu theo kết quả rà soát quyền, lưu, revision, thêm slide và nguồn |
| `backend/tests/test_agent.py`, `test_tools.py`, `test_features.py`, `test_auth_sus.py`, `test_privacy.py`, `test_skills.py` | Tái dùng cho công cụ, quyền truy cập, dữ liệu và lỗi tích hợp. Chỉ thêm test khi có hành vi còn thiếu |
| `frontend/src/__tests__/grid.test.tsx`, `chat.test.tsx`, `voice-chart-theme.test.tsx` | Giữ ca nhỏ xác định được ở cấp component |
| `frontend/e2e/app.spec.ts`, `preferences.spec.ts` | Smoke và hồi quy trình duyệt. Khi luồng Native dài, đặt ca Native ở spec riêng với backend và workspace fixture cô lập |
| `backend/eval/`, `docs/EVAL.md` | Dùng bộ chấm và mẫu báo cáo sẵn có. Đính kèm phiên bản, cấu hình, số lượt và kết quả mới khi chạy thật |

## 4. Tiêu chí nghiệm thu

- Tất cả ca P0 trong cấu hình phát hành đều đạt. Không còn lỗi mất dữ liệu, ghi/xóa ngoài phạm vi, đọc trái quyền, rò rỉ khóa hoặc tệp Office hỏng sau khi lưu.
- Các ca P1 trong cấu hình demo đạt. Tính năng tùy chọn vắng mặt được ghi là **chưa xác minh** với lý do và điều kiện kiểm thử. Không trộn kết quả mock với kết quả chạy provider thật.
- Theo ngưỡng đã ghi trong tài liệu đánh giá, bộ tác vụ AI hoàn thành ít nhất **85%**, gọi công cụ đúng ít nhất **90%**, tệp toàn vẹn **100%**, thời gian đến phản hồi đầu tiên trung bình dưới **5 giây**, tác vụ đơn trung bình dưới **60 giây** và số bước trung bình không quá **10**.
- Độ phủ backend mục tiêu **70%** trở lên. Với tập đánh giá, CER ảnh rõ không quá **5%**, độ chính xác trích bảng ít nhất **90%**, tỷ lệ phát hiện lỗi bố cục ít nhất **80%** và SUS trung bình ít nhất **70**. Báo cáo WER riêng theo ngôn ngữ và đường nhận dạng, vì tài liệu hiện tại chưa đặt ngưỡng WER.
- Mỗi ca có trạng thái **Đạt / Không đạt / Chưa xác minh / Không áp dụng**, môi trường, dữ liệu đầu vào, kết quả mong đợi/thực tế và bằng chứng cần thiết. Lỗi quyền hoặc dữ liệu kèm bước tái hiện trên fixture, mã phiên đã ẩn thông tin riêng và kết quả so sánh tệp.

Nguồn nội bộ đối chiếu phạm vi và ngưỡng [README.md](../../../README.md), [API.md](../../API.md), [DATABASE.md](../../DATABASE.md) và [EVAL.md](../../EVAL.md). Các số đo trong báo cáo đánh giá cũ chỉ dùng làm mốc so sánh.
