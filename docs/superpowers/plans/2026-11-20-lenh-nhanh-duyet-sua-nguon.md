# Kế hoạch bổ sung lệnh nhanh, duyệt sửa Word và mở vị trí nguồn

> Khi triển khai, dùng kỹ năng `executing-plans` hoặc `subagent-driven-development`. Các ô đánh dấu theo dõi từng bước.

**Mục tiêu** — Người dùng giao việc ngay tại vùng chọn, duyệt từng sửa đổi Word trên web và kiểm chứng câu trả lời bằng cách mở đúng đoạn Word hoặc vùng Excel.

**Kiến trúc** — Giữ `WorkspacePage` điều phối chat và khung xem trước. Tận dụng `Selection`, Track Changes trong DOCX, pipeline phiên bản và các công cụ đọc Word/Excel. Lưu nguồn dưới dạng metadata của tin nhắn, độc lập với lịch sử gốc của nhà cung cấp mô hình.

**Nền tảng** — React, TypeScript, FastAPI, SQLAlchemy, Alembic, python-docx, openpyxl, SheetJS, Vitest, pytest và Playwright.

**Căn cứ** — Yêu cầu về ba luồng trong cuộc trao đổi, [kiến trúc hiện tại](../../ARCHITECTURE.md), [thiết kế giao diện](../../DESIGN.md) và [giao thức hiện tại](../../API.md).

## Phạm vi bản đầu

- Lệnh nhanh áp dụng cho đoạn trong dàn ý Word và ô hoặc vùng ô Excel. Word có **Rút gọn**, **Sửa chính tả**, **Viết trang trọng**. Excel có **Tóm tắt dữ liệu**, **Giải thích công thức**.
- Mỗi đề xuất Word do trợ lý tạo được duyệt độc lập. Người dùng đọc nội dung trước và sau, chọn **Chấp nhận** hoặc **Từ chối**, rồi có thể hoàn tác quyết định từ lịch sử tệp.
- Nguồn lấy từ các lần đọc thành công trong cùng lượt, trên các tệp thuộc phiên. Một câu trả lời có thể dẫn đến nhiều tệp. Nguồn Word mở ở dàn ý. Nguồn Excel mở đúng trang tính và địa chỉ.
- Dùng API, giao diện, theme và thư viện sẵn có. Giao diện tiếng Việt, thao tác được bằng bàn phím và dùng được ở cả bố cục rộng lẫn hẹp.

## Kiểm tra ưu tiên

| Tình huống | Hành vi cần nghiệm thu | Hạng mục |
|---|---|---|
| Người dùng đổi tệp/vùng sau khi chọn lệnh, hoặc đã có bản nháp | Giữ bản nháp và báo khi phạm vi đã đổi. Gửi yêu cầu nhanh chỉ sau thao tác xác nhận của người dùng. | 2 |
| Hai tab duyệt cùng một thay đổi, hoặc một lượt agent đang sửa tệp đó | Chỉ thao tác còn khớp với bản gốc được ghi. Tải lại khi nhận xung đột. | 1 |
| Chấp nhận thay đổi giữ nguyên chữ nhưng bỏ Track Changes | DOCX thật và lịch sử đều phản ánh quyết định. | 1 |
| Nguồn có mã bịa, hoặc một số phiên bản được dùng lại sau hoàn tác | Chỉ hiển thị mã phát từ lần đọc thành công. Kiểm tra fingerprint trước khi định vị. | 3–4 |
| Nguồn trỏ đến sheet khác, đoạn Word khi đang xem bản in, hoặc ô nằm ngoài 300 dòng/40 cột đầu | Chuyển chế độ hoặc cửa sổ lưới rồi cuộn và tô sáng đúng vị trí. | 4 |

## 1. Duyệt từng đề xuất Word

**Tệp liên quan** — `backend/app/tools/word.py`, `backend/app/api/files.py`, `backend/app/tools/executor.py`, `backend/app/versioning/{store,diff}.py`, `frontend/src/api.ts`, `frontend/src/types.ts`, `frontend/src/components/PreviewPane.tsx`, `frontend/src/pages/WorkspacePage.tsx`. Tạo `frontend/src/components/WordReview.tsx` cho giao diện duyệt. Kiểm thử tại `backend/tests/test_tools.py`, `backend/tests/test_api.py`, `frontend/src/__tests__/word-review.test.tsx`.

**Giao diện dữ liệu**

- `GET /api/files/{file_id}/suggestions` → `{ revision: string, suggestions: { id: string, paragraph: number, before: string, after: string }[] }`.
- `POST /api/files/{file_id}/suggestions/{id}/resolve` nhận `{ revision: string, decision: "accept" | "reject" }` và trả `{ file, diff, summary }`, cùng hình dạng với sửa ô trực tiếp. Trả `409` khi bản đã đổi hoặc đề xuất đã được xử lý, `404` cho tệp không truy cập được.
- `id` lấy từ ID của cặp Track Changes được xác thực trong đoạn. `revision` là SHA-256 của đúng bản DOCX đã đọc. Chỉ số đoạn trong API là 0-based như `word_inspect`.

- [ ] Viết test tạo hai đề xuất trên hai đoạn có định dạng và văn bản dài hơn 300 ký tự. Xác nhận API trả đủ nội dung. Chấp nhận đề xuất thứ nhất cho đúng chữ mới và giữ đề xuất thứ hai. Từ chối đề xuất thứ hai khôi phục các run gốc. Thêm ca chữ trước và sau giống nhau, xung đột ghi, tệp của người khác và hoàn tác từng quyết định.
- [ ] Chạy `python -m pytest tests/test_tools.py tests/test_api.py -q` từ `backend/` để thấy test mới thất bại ở hành vi còn thiếu.
- [ ] Làm phần đọc/duyệt trong `word.py`. Nhận diện cặp `w:del`/`w:ins` do trợ lý tạo, cùng đoạn và đúng cấu trúc mà `_suggest` sinh ra. Khi chấp nhận, giữ các run bên trong `w:ins` và bỏ `w:del`. Khi từ chối, đưa các run gốc ra khỏi `w:del`, đổi `w:delText` về `w:t` và bỏ `w:ins`. Các cấu trúc Track Changes khác được giữ nguyên. Xác minh mỗi ID ánh xạ duy nhất tới một cặp trong bản hiện tại.
- [ ] Dùng `get_file_or_404` ở cả hai route. Ghi trên tệp tạm và đưa vào lịch sử qua `store.apply_change` với `turn_id=None`. Bổ sung kiểm tra bản gốc và ghi dưới khóa chung cho thao tác cập nhật tệp, kể cả agent, hoàn tác, làm lại và khôi phục. Với PostgreSQL khóa hàng tệp trong giao dịch, với SQLite tuần tự hóa ghi qua giao dịch ghi. Kiểm tra lại bản gốc trước khi áp bản tạm để lượt agent chạy lâu không ghi đè quyết định vừa lưu. Bảo đảm diff Word tính thay đổi Track Changes kể cả khi văn bản hiển thị giống nhau.
- [ ] Viết và chạy test giao diện cho hai hàng đề xuất, trạng thái đang lưu, xử lý `409` bằng tải lại và giữ focus sau khi một đề xuất biến mất. Gắn **Duyệt đề xuất** vào khung Word, hiển thị hai nội dung cạnh nhau hoặc xếp dọc ở màn hình hẹp. Nút **Đến đoạn** cuộn đến đúng mục trong dàn ý. Sau khi lưu, tải lại đề xuất, xem trước và lịch sử qua luồng cập nhật tệp hiện có.
- [ ] Chạy lại pytest mục tiêu, rồi `npm test -- src/__tests__/word-review.test.tsx` từ `frontend/`. Nghiệm thu khi tải DOCX xuống và mở trong Word thấy đề xuất còn chờ cùng nội dung với giao diện web. Mỗi quyết định tạo một phiên bản riêng.

## 2. Lệnh nhanh cạnh vùng chọn

**Tệp liên quan** — `frontend/src/components/{PreviewPane,ChatPanel}.tsx`, `frontend/src/pages/WorkspacePage.tsx`, `frontend/src/{types,useChatSocket}.ts`, `frontend/src/styles.css`, `backend/app/api/ws.py`, `backend/app/agent/{loop,prompts}.py`, `backend/app/tools/executor.py`. Kiểm thử tại `frontend/src/__tests__/{grid,chat}.test.tsx` và `backend/tests/test_agent.py`.

**Giao diện dữ liệu** — `QuickActionDraft = { action: QuickActionId; selection: Selection; fileId: string; version: number; text: string }`. Các ID là `word_shorten`, `word_fix_spelling`, `word_formalize`, `excel_summarize`, `excel_explain_formula`. Sự kiện `chat` nhận thêm `quick_action?` gồm `action` và `version`. `selection` và `active_file` dùng các trường đang có.

- [ ] Viết test chọn một đoạn Word, kéo vùng `B2:D5` và chọn vùng bằng Shift + mũi tên. Kiểm tra nút hiện cạnh vùng, hoạt động qua Tab/Enter, Escape đóng, không mở khi đang sửa ô, và bấm nút chỉ điền bản nháp. Thêm ca bản nháp có sẵn, đổi sheet/tệp/vùng, và Excel một ô.
- [ ] Viết test agent cho lệnh Word chỉ được đọc và tạo Track Changes ở đúng đoạn, lệnh Excel chỉ được đọc, lệnh nhanh sai loại tệp hoặc sai phiên bản bị từ chối. Kiểm tra lệnh chat thường vẫn dùng chế độ hiện tại.
- [ ] Chạy từ `frontend/` `npm test -- src/__tests__/grid.test.tsx src/__tests__/chat.test.tsx` và từ `backend/` `python -m pytest tests/test_agent.py -q` để xác nhận các hành vi mới còn thiếu.
- [ ] Hiển thị nhóm nút cạnh hàng Word được chọn gần nhất hoặc cạnh ô neo/lưới Excel sau khi kết thúc kéo. Giới hạn vị trí trong khung xem trước và dùng cạnh lưới làm điểm đặt khi chỗ cạnh ô quá hẹp. Kiểm tra bằng bàn phím và tránh che vùng đang sửa.
- [ ] `WorkspacePage` giữ phạm vi của lệnh tại thời điểm bấm. `ChatPanel` điền prompt và đưa focus vào ô nhập. Nếu bản nháp đang có chữ, cho người dùng chọn thay bản nháp hoặc giữ nguyên. Giữ ID lệnh khi người dùng sửa câu chữ. Nếu phạm vi hoặc bản đang hiển thị đổi trước khi gửi, hiển thị yêu cầu chọn lại và giữ nội dung bản nháp. Sau khi huỷ lệnh nhanh, người dùng có thể gửi bản nháp dưới dạng yêu cầu thường.
- [ ] Backend xác thực ID, loại tệp, phiên bản và phạm vi. Dùng kiểu lệnh để giới hạn cả danh sách tool công bố lẫn quyền chạy tool. Word cho phép `word_inspect` và `word_suggest_edit` trong vùng. Excel cho phép `excel_inspect` và `excel_read_range` trong tệp hiện hành. Áp phạm vi vào tool đọc dữ liệu của lệnh nhanh, kể cả chọn một ô. Các giới hạn bổ sung chỉ áp dụng khi có `quick_action`.
- [ ] Chạy từ `frontend/` `npm test -- src/__tests__/grid.test.tsx src/__tests__/chat.test.tsx` và từ `backend/` `python -m pytest tests/test_agent.py -q`. Demo Word phải đi tiếp được vào trình duyệt đề xuất của hạng mục 1.

## 3. Tạo và lưu nguồn từ dữ liệu agent đã đọc

**Tệp liên quan** — `backend/app/tools/executor.py`, `backend/app/agent/{loop,prompts}.py`, `backend/app/api/{ws,sessions}.py`, `backend/app/db.py`, một migration tại `backend/app/migrations/versions/`, `docs/API.md`. Tạo `backend/app/agent/sources.py` cho mô hình nguồn và việc đối chiếu mã. Test bằng `backend/tests/{test_agent,test_api,test_db}.py`.

**Giao diện dữ liệu** — `Source = { id, file_id, file_name, version, revision, target }`. `target` là `{ kind: "docx", paragraph: number }` hoặc `{ kind: "xlsx", sheet: string, range: string }`. `message.done` và mỗi tin nhắn của `GET /api/sessions/{id}/messages` có thể mang `sources: Source[]`. Tin nhắn cũ trả danh sách rỗng.

- [ ] Viết test agent mock đọc một đoạn Word và một vùng Excel rồi trả lời có `[S1]` và `[S2]`. Assert vị trí đến đúng dữ liệu tool trả về, mã `[S99]` bị loại, các lượt đọc thất bại không sinh nguồn và tải lại lịch sử vẫn có đúng nguồn. Kiểm tra với PII bật, payload gửi model vẫn qua bộ che PII và `Message.raw` còn nguyên theo định dạng provider.
- [ ] Chạy `python -m pytest tests/test_agent.py tests/test_api.py tests/test_db.py -q` từ `backend/` để thấy test mới thất bại ở giao diện nguồn.
- [ ] Khi chạy `word_inspect` hoặc `excel_read_range`, lấy nội dung và fingerprint SHA-256 từ cùng bản đọc ổn định. Tạo nguồn từ tệp đã được executor phân giải và địa chỉ thật trong kết quả tool. Word tạo một mã trên mỗi đoạn trả về, Excel một mã trên mỗi vùng đọc. Khử trùng theo tệp, fingerprint và vị trí. Prompt hướng dẫn dùng `[S<n>]` ngay sau ý có căn cứ. Backend chỉ xuất mã khớp nguồn đã cấp trong lượt và bỏ mọi mã không hợp lệ ở bản trả lời hiển thị cuối cùng.
- [ ] Lưu metadata ở cột JSON nullable `Message.sources` qua Alembic. Ghi metadata cho đúng tin nhắn kết thúc lượt. Giữ nội dung `raw` của provider và tương thích các lượt dừng/lỗi. Dùng cùng metadata cho `message.done` và REST tải lịch sử. Cập nhật `docs/API.md`.
- [ ] Chạy lại pytest mục tiêu. Xác nhận lịch sử của phiên có trước migration vẫn đọc được và nguồn của lượt mới tồn tại sau tải lại.

## 4. Mở đúng nguồn trong khung xem trước

**Tệp liên quan** — `backend/app/api/files.py`, `frontend/src/{api,types,useChatSocket}.ts`, `frontend/src/pages/WorkspacePage.tsx`, `frontend/src/components/{ChatPanel,Markdown,PreviewPane}.tsx`, `frontend/src/styles.css`. Kiểm thử tại `backend/tests/test_api.py`, `frontend/src/__tests__/{chat,grid}.test.tsx`, `frontend/e2e/app.spec.ts`.

**Giao diện dữ liệu** — `POST /api/files/{file_id}/source-location` nhận `{ revision, target }` và trả vị trí đã xác thực cùng phiên bản đang hiển thị. Tệp không truy cập được trả `404`. Bản nội dung đã đổi trả `409`. Frontend giữ `previewLocation` tách khỏi `selection` dùng khi gửi lệnh.

- [ ] Viết test click nguồn của tệp khác, Excel ở sheet khác tại `AX450:AZ452`, Word từ chế độ bản in, và click lại cùng nguồn. Kiểm tra nguồn cũ sau hoàn tác rồi ghi một bản mới cùng số phiên bản phải báo **Nguồn thuộc phiên bản cũ. Hãy hỏi lại để cập nhật.** Kiểm tra tải lại hội thoại và nguồn của tệp ngoài phiên.
- [ ] Chạy từ `frontend/` `npm test -- src/__tests__/chat.test.tsx src/__tests__/grid.test.tsx` và từ `backend/` `python -m pytest tests/test_api.py -q` để thấy đường dẫn hiện chưa mở vị trí.
- [ ] Route xác thực quyền bằng `get_file_or_404`, fingerprint bản hiện hành và tính hợp lệ của vị trí trong định dạng tương ứng. Dùng fingerprint thay vì chỉ dựa vào số phiên bản, vì ứng dụng gộp nhiều thay đổi trong một lượt và tái sử dụng số sau khi bỏ nhánh làm lại.
- [ ] `useChatSocket` ánh xạ nguồn cả trên stream kết thúc và khi nạp lịch sử. Hiển thị nút ngay tại dấu nguồn của câu trả lời đã hoàn tất, có nhãn như **Báo cáo.docx · Đoạn 4** và **Doanh thu.xlsx · Quý 1 · B2:D5**. Chỉ nút từ metadata đã xác thực mới gọi hành động mở nguồn.
- [ ] `WorkspacePage` chỉ điều hướng đến tệp thuộc phiên. Tải bản xem trước với fingerprint kỳ vọng và kiểm tra từ chính bản nội dung được trả bởi `/outline` hoặc `/content` để phát hiện thay đổi giữa lúc xác thực và lúc hiển thị. Sau khi tải đúng bản, chuyển Word về dàn ý hoặc đặt đúng sheet Excel, cuộn và tô nổi bật vị trí. Nếu Excel vượt giới hạn lưới hiện tại, chuyển cửa sổ hàng/cột quanh ô đầu nguồn và giữ nhãn theo tọa độ thực. Nếu Word vượt giới hạn dàn ý hiện tại, dùng truy vấn `start`/`limit` để tải cửa sổ quanh đoạn nguồn. Dùng số thứ tự điều hướng để bỏ phản hồi muộn khi người dùng bấm nguồn khác.
- [ ] Chạy lại test mục tiêu và Playwright. Mở nguồn phải giữ nguyên vùng dùng cho lệnh đang soạn. Với phiên bản đã đổi, chỉ hiện thông báo và giữ nguyên vị trí hiện tại.

## Nghiệm thu tích hợp

- [ ] Từ `backend/`, dùng môi trường ảo của dự án khi có và chạy `python -m pytest -q`. Chạy thêm các ca migration và ghi đồng thời trên PostgreSQL dùng cơ sở dữ liệu kiểm thử theo `docs/DATABASE.md`.
- [ ] Từ `frontend/`, chạy `npm test`, `npm run build` và `npm run e2e`. Luồng Playwright dùng provider mock có dữ liệu cố định.
- [ ] Demo Word bằng chuột và bàn phím. Chọn đoạn → **Rút gọn** → gửi → xem trước/sau → chấp nhận một đề xuất, từ chối đề xuất khác → hoàn tác → tải DOCX.
- [ ] Demo có nguồn. Đặt câu hỏi dựa trên một DOCX và một XLSX → mở từng nguồn → kiểm tra đoạn và sheet/vùng → tải lại hội thoại và mở lại → sửa tệp và kiểm tra phản hồi cho nguồn cũ.
- [ ] Thử trên màn hình hẹp và với ít nhất một provider thật. Với bài HCI, so sánh luồng gõ lệnh và luồng lệnh nhanh theo thời gian hoàn thành, số lần nhầm phạm vi và tỉ lệ tìm đúng nguồn.

Các hạng mục 1 và 2 tạo thành một luồng demo. Hạng mục 3 triển khai được độc lập với luồng đó, hạng mục 4 dùng giao diện dữ liệu từ hạng mục 3. Mỗi hạng mục có thể được đưa lên một commit riêng sau khi kiểm thử.
