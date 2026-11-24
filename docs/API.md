# Đặc tả API

Backend mặc định ở `http://localhost:8000`. Tài liệu OpenAPI tự sinh: `http://localhost:8000/docs`.
Lỗi trả về dạng `{"detail": "thông báo tiếng Việt"}`.

## REST

### Phiên

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/health` | `{ok: true}` |
| POST | `/api/sessions` | Tạo phiên. Body tuỳ chọn `{"kind": "xlsx" \| "docx" \| "pptx"}` → kèm sẵn một tệp trống loại đó |
| GET | `/api/sessions` | Phiên gần đây (sửa gần nhất trước): `{id, title, updated_at, kind, files, message_count, preview}` |
| GET | `/api/sessions/{sid}` | Một phiên |
| PATCH | `/api/sessions/{sid}` | Đổi tên `{"title": "..."}` |
| DELETE | `/api/sessions/{sid}` | Xoá phiên cùng mọi tệp, phiên bản, ảnh, lịch sử (không hoàn tác được) |
| GET | `/api/sessions/{sid}/messages` | Lịch sử hiển thị `[{id, role: user\|model, text, turn_id, sources}]` |
| POST | `/api/sessions/{sid}/undo-last` | Hoàn tác mọi thay đổi tệp của yêu cầu gần nhất (409 nếu không có) |
| GET | `/api/sessions/{sid}/turns` | Chỉ số từng yêu cầu: `status, steps, tool_calls, tool_errors, first_token_ms, duration_ms, input_tokens, output_tokens, provider, model` |
| GET | `/api/sessions/{sid}/assets` | Tên các ảnh đã gửi (`anh-1.jpg`, …) |
| GET | `/api/sessions/{sid}/assets/{name}` | Tải một ảnh |
| POST | `/api/sessions/{sid}/transcribe` | Giọng nói → văn bản (multipart `audio`) — dự phòng khi trình duyệt không có Web Speech API |

### Tệp và phiên bản

| Method | Đường dẫn | Mô tả |
|---|---|---|
| POST | `/api/sessions/{sid}/files` | Tải tệp (multipart `file`) → `OfficeFile` |
| GET | `/api/sessions/{sid}/files` | Danh sách tệp (cả tệp trợ lý tạo) |
| GET | `/api/files/{fid}/content` | Nội dung bản hiện tại |
| GET | `/api/files/{fid}/outline` | Dàn ý: sheet + 6 dòng đầu / các đoạn / các slide + ghi chú |
| GET | `/api/files/{fid}/pages` | Render trang/slide: `{available, pages, version}` (`available=false` nếu chưa có LibreOffice) |
| GET | `/api/files/{fid}/pages/{i}.png` | Ảnh trang/slide thứ i (gọi `/pages` trước) |
| GET | `/api/files/{fid}/thumbnail.png?v=<phiên bản>` | Ảnh thu nhỏ trang/slide/bảng đầu (LibreOffice nếu có, không thì vẽ từ nội dung), cache theo phiên bản |
| GET | `/api/files/{fid}/versions` | Lịch sử (mới nhất trước): `[{number, request, summary, source, diff, current}]` |
| POST | `/api/files/{fid}/undo` | Lùi về phiên bản trước (= hoàn tác yêu cầu gần nhất trên tệp) |
| POST | `/api/files/{fid}/redo` | Tiến tới phiên bản sau |
| POST | `/api/files/{fid}/restore/{n}` | Khôi phục nội dung phiên bản n thành **phiên bản mới** (hoàn tác được) |
| PUT | `/api/files/{fid}/cells` | Người dùng sửa ô trực tiếp trên lưới: `{sheet, cells: [{ref, value}]}` (≤ 500 ô). `"=..."` là công thức, `"3,5"`/`"3.5"` thành số, `""`/`null` xoá ô. Ghi qua `excel_write_cells` (kiểm tra công thức, ghi nguyên tử) → mỗi lần là một phiên bản. Trả `{file, diff, summary}`; công thức lỗi → 422 |
| GET | `/api/files/{fid}/equations` | Công thức toán trong tệp Word theo thứ tự: `[{latex, display}]` — bản in vẽ lại bằng KaTeX |
| GET | `/api/files/{fid}/suggestions` | Các đề xuất Word đang chờ duyệt. Trả `{revision, suggestions: [{id, paragraph, before, after}]}` |
| POST | `/api/files/{fid}/suggestions/{id}/resolve` | Nhận `{revision, decision: "accept" \| "reject"}` và trả `{file, diff, summary}`. Tệp hoặc đề xuất đã đổi trả 409 |
| POST | `/api/files/{fid}/source-location` | Nhận `{revision, target}` và trả `{target, version}`. Tệp nguồn đã đổi trả 409 |

`/content` và `/outline` nhận tham số `revision` để kiểm tra mã SHA-256 của nội dung trước khi hiển thị nguồn.
Với Word, `/outline` hỗ trợ `start` và `limit` để đọc một phần dàn ý. Chỉ số đoạn bắt đầu từ 0.

`OfficeFile = {id, name, kind: xlsx|docx|pptx, current_version, oldest_version, latest_version}`
— nút Hoàn tác bật khi `current > oldest`, Làm lại bật khi `current < latest`.

### Tài khoản (chỉ khi `AUTH_ENABLED=true`)

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/auth/me` | `{enabled, user, can_register}` — `enabled=false`: chạy một người, không cần đăng nhập |
| POST | `/api/auth/register` | `{email, name, password ≥ 8 ký tự}` → đặt cookie `oa_session` (HttpOnly, SameSite=Lax). Người đầu tiên là quản trị |
| POST | `/api/auth/login` | `{email, password}` → cookie. Sai → 401 (cùng thông báo cho email sai và mật khẩu sai) |
| POST | `/api/auth/logout` | Thu hồi token, xoá cookie |

Khi bật: mọi API phiên/tệp/WebSocket cần đăng nhập (401) và chỉ thấy phiên của mình (của người khác → 404);
`PUT /api/settings`, `GET /api/sus/summary`, `/api/sus/export.csv` chỉ dành cho quản trị (403).

### Phiếu SUS

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/sus/questions` | 10 câu SUS tiếng Việt + nhãn thang 1–5 |
| POST | `/api/sus` | `{answers: [10 số 1–5], participant, comment}` → `{id, score}` (câu lẻ: điểm − 1, câu chẵn: 5 − điểm, tổng × 2,5) |
| GET | `/api/sus/summary` | `{n, mean, sd, min, max, target: 70, meets_target, per_question, responses}` |
| GET | `/api/sus/export.csv` | Xuất toàn bộ phiếu (UTF-8 có BOM để Excel mở đúng tiếng Việt) |

### Cài đặt

| Method | Đường dẫn | Mô tả |
|---|---|---|
| GET | `/api/settings` | `{provider, models, ollama_base_url, pii_masking, has_key: {gemini, openai}, render_available}` |
| PUT | `/api/settings` | Sửa một phần, có hiệu lực từ yêu cầu chat kế tiếp |
| POST | `/api/settings/models/fetch` | Nhận `{provider, api_key?, ollama_base_url?, custom_base_url?}` và trả `{models, latency_ms}`. Dùng khoá nhập mới hoặc khoá đã lưu. Thử kết nối bằng API danh sách model, giữ nguyên cài đặt đã lưu. Khi bật đăng nhập, yêu cầu quyền quản trị. |

```jsonc
// PUT /api/settings — mọi trường đều tuỳ chọn
{"provider": "ollama",
 "models": {"ollama": {"agent": "qwen3", "lite": ""}},
 "ollama_base_url": "http://localhost:11434/v1",
 "pii_masking": true,
 "api_keys": {"gemini": "AIza..."}}   // chỉ ghi; "" = xoá khoá đã lưu. Không bao giờ được trả về.
```

Nhà cung cấp `custom` dùng `custom_name`, `custom_base_url`, `models.custom` và khoá tuỳ chọn `api_keys.custom`. Base URL trỏ đến API tương thích OpenAI hỗ trợ `GET /models` và `POST /chat/completions`. Khi đổi Base URL, khoá đã lưu chỉ được thay bằng khoá được nhập cho địa chỉ mới.

## Skill

| Method | Path | Hành vi |
| --- | --- | --- |
| GET | `/api/skills` | Danh mục skill đang bật |
| GET | `/api/skills/manage` | Danh mục quản trị kèm nội dung |
| POST | `/api/skills` | Nhập hoặc thay thế skill theo tên trong `{content}` |
| PUT, PATCH, DELETE | `/api/skills/{name}` | Thay `{content}`, đổi `{enabled}` hoặc xóa skill đã nhập |

Đường dẫn quản trị và các thao tác ghi dùng quyền quản trị khi bật đăng nhập. `SKILL.md` tối đa 16 KiB và gồm YAML `name`, `description` cùng hướng dẫn Markdown.

## WebSocket `/ws/sessions/{sid}`

Phiên không tồn tại → đóng với mã `4404`.

### Client → server

```jsonc
{"type": "chat",
 "text": "Tô đỏ các giá trị âm",
 "images": [{"mime": "image/jpeg", "data": "<base64>"}],          // tuỳ chọn
 "selection": {"file": "dt.xlsx", "sheet": "Doanh thu", "range": "B2:D10"},   // tuỳ chọn
 "active_file": "dt.xlsx",                                          // tệp đang hiển thị = đối tượng mặc định
 "skill": "ra-soat-van-ban"}                // tùy chọn, chỉ áp dụng cho lượt chat thường
{"type": "confirm.response", "id": "<id từ confirm.request>", "approved": true}
{"type": "cancel"}                                                   // dừng lượt đang chạy
```

`selection` theo loại tệp: Excel `{file, sheet, range}`, Word `{file, paragraphs: [0, 2]}`,
PowerPoint `{file, slides: [1]}` (chỉ số từ 0).

Lệnh nhanh gửi thêm `quick_action: {action, version}` cùng tệp và vùng chọn.
`action` nhận `word_shorten`, `word_fix_spelling`, `word_formalize`, `excel_summarize` hoặc
`excel_explain_formula`. Lệnh Word tạo Track Changes, lệnh Excel chỉ đọc vùng đã chọn.

### Server → client

| type | Trường | Ý nghĩa |
|---|---|---|
| `turn.start` | `turn_id, provider, model` | Bắt đầu xử lý |
| `message.delta` | `text` | Một đoạn chữ model đang viết |
| `message.done` | `text, sources` | Câu trả lời hoàn chỉnh (thay cho các delta) và những nguồn đã dẫn |
| `tool.start` | `id, name, args` | Bắt đầu gọi tool |
| `tool.result` / `tool.error` | `id, name, result` | Kết quả tool (`result.error` khi lỗi) |
| `file.changed` | `file_id, file_name, version, summary, diff` | Tệp vừa đổi/được tạo → tải lại xem trước, tô màu diff |
| `confirm.request` | `id, tool, args` | Xác nhận thao tác Office. Tự từ chối sau 120 s. |
| `session.title` | `title` | Tên phiên vừa được đặt |
| `turn.cancelled` | | Lượt đã dừng theo yêu cầu |
| `error` | `message` | Lỗi hiển thị cho người dùng |
| `turn.end` | `turn_id` | Kết thúc lượt (luôn được gửi) |

Nguồn có dạng `{id, file_id, file_name, version, revision, target}`. `id` khớp dấu `[S1]`, `[S2]`
trong câu trả lời. `target` là `{kind: "docx", paragraph}` hoặc `{kind: "xlsx", sheet, range}`.
Tin nhắn cũ trả `sources: []`.

### Định dạng diff

```jsonc
// tệp mới
{"created": true}
// xlsx — kind: "value" (đổi giá trị/công thức) hoặc "format" (đổi định dạng)
{"cells": [{"sheet": "Doanh thu", "ref": "B14", "kind": "value", "before": null, "after": "=SUM(B2:B13)"}],
 "values_total": 1, "formats_total": 0,
 "charts": [{"sheet": "Doanh thu", "before": 0, "after": 1}],
 "conditional": [{"sheet": "Doanh thu", "before": 0, "after": 1}],
 "sheets_added": [], "sheets_removed": []}
// docx — so theo đoạn (gồm style và định dạng run)
{"paragraphs": [{"op": "replace", "before_index": 1, "after_index": 1, "before": ["cũ"], "after": ["mới"]}],
 "tables": {"before": 0, "after": 1}}
// pptx — slide có chữ, ghi chú hoặc vị trí hình thay đổi
{"slides": [{"index": 0, "before": "Tiêu đề\nCũ", "after": "Tiêu đề\nMới"}]}
```
## Workspace cục bộ

Các API sau hoạt động khi bật `LOCAL_WORKSPACE_ENABLED` trên Windows, qua địa chỉ loopback của giao diện đã cấu hình. Đường dẫn tệp tương đối so với thư mục được cấp bởi hộp thoại của hệ điều hành. Dùng `/` giữa các thư mục.

| Phương thức và đường dẫn | Nội dung |
| --- | --- |
| `GET /api/workspaces/capability` | Trả `enabled` để giao diện quyết định có hiện nút mở workspace. |
| `GET /api/workspaces?cursor=` | Liệt kê workspace đã lưu của người dùng. |
| `DELETE /api/workspaces/{id}` | Gỡ khỏi danh sách và ngắt kết nối. Chọn lại cùng thư mục để mở workspace cùng các phiên và quyền đã lưu. |
| `POST /api/workspaces` | Mở bộ chọn thư mục. Truyền `workspace_id` khi kết nối lại. Hủy chọn trả 204. |
| `POST /api/workspaces/{id}/connection` | Kết nối lại thư mục đã lưu sau khi xác minh định danh trên ổ đĩa. |
| `DELETE /api/workspaces/{id}/connection` | Ngắt quyền truy cập thư mục trong tiến trình hiện tại. |
| `GET /api/workspaces/{id}/entries?directory=&cursor=` | Liệt kê từng thư mục, kèm quyền hiệu lực và đường dẫn các ngoại lệ. |
| `GET /api/workspaces/{id}/file-rules?cursor=` | Đọc các ngoại lệ, kể cả với các tên tệp chưa tồn tại. |
| `GET /api/workspaces/{id}/file-rules/effective?path=&directory=` | Đọc quyền hiệu lực, quyền bị chặn trực tiếp và quyền kế thừa từ thư mục cha. |
| `PUT /api/workspaces/{id}/file-rules` | Lưu `relative_path` và danh sách `denied` gồm `read`, `edit`, `delete`, `create`. Đặt `directory: true` để áp dụng cho cả thư mục và cây con, dùng đường dẫn rỗng cho thư mục gốc. Danh sách rỗng xóa ngoại lệ trực tiếp. |
| `GET /api/workspaces/{id}/content?path=` | Tải nội dung tệp gốc dưới dạng nhị phân. |
| `GET /api/workspaces/{id}/preview?path=` | Đọc bản xem trước. Khi truy cập từ nguồn trích dẫn có thêm `revision` và `paragraph` hoặc `sheet` cùng `cells`. |
| `GET /api/workspaces/{id}/history?path=` | Liệt kê các bản đã lưu trước khi sửa, kèm revision hiện tại. |
| `POST /api/workspaces/{id}/restore` | Khôi phục bản lưu với `path`, `snapshot` và `revision` hiện tại. |
| `GET /api/workspaces/{id}/suggestions?path=` | Liệt kê các đề xuất sửa Word đang chờ duyệt. |
| `POST /api/workspaces/{id}/suggestions` | Duyệt đề xuất theo `path`, `suggestion_id`, `decision` và `revision`. |
| `PUT /api/workspaces/{id}/cells` | Sửa một ô Excel với `path`, `revision`, `sheet`, `ref` và `value`. |

`POST /api/sessions` nhận `workspace_id` để mở một phiên gắn với thư mục cục bộ. WebSocket phiên gửi `workspace.changed` với đường dẫn tương đối của tệp khi công cụ thay đổi cây tệp hoặc nội dung.
