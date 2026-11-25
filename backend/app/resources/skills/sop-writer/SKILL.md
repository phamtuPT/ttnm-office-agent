---
name: sop-writer
title: Quy trình chuẩn SOP
description: Chuyển thực tế hiện có thành tài liệu SOP hoặc quy định với vai trò, các bước, điểm kiểm tra, xử lý ngoại lệ và lịch sử phiên bản, bàn giao dưới dạng Word.
kinds: [docx]
---
# Quy trình chuẩn SOP / Quy định (SOP writer)

Deliver an executable, auditable SOP or policy Word document using `word_inspect`, `word_create_document`, `word_insert_paragraph`, and `word_insert_table`.

## Workflow

1. Decide the document type first: an SOP (step-by-step execution) or a policy (who may do what and violation rules). Split if both are mixed.
2. Fix boundaries (ask where unclear): triggering condition, final deliverable, scope (departments/roles), systems/forms involved, and known failure points.
3. Lay out the main flow chronologically: each step has one action, one executing role, one input, and one output (group into phases when >12 steps).
4. Set checkpoints wherever approval, verification, or record-keeping is required: what is checked, by whom, failure action, and audit record.
5. Add exception handling (table: `Tình huống | Cách xử lý | Báo cáo lên | Thời hạn`) covering timeouts, missing materials, outages, or absences.
6. Build the Word document titled `<Tên quy trình> SOP vN`. After delivering, list owners, deadlines, and thresholds marked "TBD" for confirmation.

## Document structure

- Document metadata table: code / version / effective date / author / approver / scope.
- Purpose, Definitions, Roles & Responsibilities table (`Vai trò | Trách nhiệm | Thẩm quyền`).
- Process overview & Step-by-step details (`Bước | Người thực hiện | Hành động | Đầu vào / Đầu ra | Điểm kiểm tra | Thời hạn`).
- Exception handling table, Related forms/records, and Version history table.

## Rules

- Use auditable timeframes ("trong 2 ngày làm việc") and role titles instead of personal names; avoid vague terms like "nhanh chóng" or "cố gắng".
- Use placeholder "theo quy định nội bộ và pháp luật hiện hành" for disciplinary penalties or financial approval limits rather than inventing numbers.
