---
name: weekly-report
title: Báo cáo tuần / tháng
description: Chuyển tiến độ công việc rời rạc thành báo cáo tuần/tháng có cấu trúc với kết quả, dữ liệu, rủi ro và kế hoạch tới, bàn giao dưới dạng Word.
kinds: [docx]
---
# Báo cáo tuần / tháng (Weekly report)

Turn scattered notes, task lists, or chat logs into a ready-to-submit Word status report using `word_inspect`, `word_create_document`, `word_insert_paragraph`, and `word_insert_table`.

## Workflow

1. Sort input material into four buckets: Completed (`Đã hoàn thành`), In Progress (`Đang thực hiện`), Risks & Blockers (`Rủi ro & vướng mắc`), and Next Period Plan (`Kế hoạch kỳ tới`). Ask briefly for missing key numbers/dates rather than inventing them.
2. Build the Word document (`word_create_document` or update active `.docx`):
   - Title (`Báo cáo Tuần N / YYYY` or user-specified title), followed by a max 3-line executive overview.
   - **Kết quả chính**: conclusion line + supporting metric/evidence per item (or summary table via `word_insert_table`).
   - **Đang triển khai**: status and expected completion date.
   - **Rủi ro & hỗ trợ cần thiết**: blocker, impact, needed decision.
   - **Kế hoạch kỳ tới**: concrete deliverables with owners/dates.
3. Keep every bullet conclusion-first, quantified where possible, max two lines, zero filler.
4. Close the reply in 1–2 sentences summarizing highlights and any suggested adjustments.
