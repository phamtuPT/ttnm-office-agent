---
name: business-report
title: Báo cáo kinh doanh
description: Viết báo cáo kinh doanh trong Word với cấu trúc cố định (tóm tắt điều hành, bối cảnh, phân tích, khuyến nghị, phụ lục), số liệu có nguồn và giọng văn nhất quán.
kinds: [docx]
---
# Báo cáo kinh doanh (Business report)

Use Word document tools (`word_inspect`, `word_create_document`, `word_replace_paragraph`, `word_insert_paragraph`, `word_insert_table`).

## Before writing

1. Pin down four things from the request and attached/workspace files (ask only if genuinely missing and cannot be inferred): the decision the report supports, the reader (executive, team, client, regulator), the time period or scope, and the length (default: 2–4 pages).
2. Read every referenced file in full before drafting. Numbers, names and dates come strictly from those sources, never from memory or invented estimates.
3. Write the one-sentence conclusion first.

## Structure

Use real heading styles (`Heading 1` / `Heading 2`), real numbered lists, and real Word tables (`word_insert_table`).

1. **Executive summary / Tóm tắt điều hành** — 3–6 sentences: the conclusion, 2–3 supporting facts, and what decision/action is requested.
2. **Background / Bối cảnh** — Why the question exists now, scope, and period.
3. **Findings / Phân tích** — One subsection (`Heading 2`) per finding ordered by importance. First sentence = one-line finding, then evidence, comparison tables, and cited figures with units and periods.
4. **Recommendations / Khuyến nghị** — Numbered actions with owner, time frame, and risk of inaction, tracing back to findings.
5. **Risks and open questions / Rủi ro & vấn đề mở** — Short bullets on assumptions and unknowns.
6. **Appendix / Phụ lục** — Source list, detailed tables, definitions (only when needed).

## Style & Verification

- Plain, declarative sentences; prefer specific figures ("fell 12% in Q3") over vague adjectives.
- Tables: header row with units, numbers right-aligned, max 6 columns, with a one-line caption above each table.
- Keep the report strictly in the user's language throughout (including headings).
- Before finishing, inspect the document (`word_inspect`) to verify heading consistency and tell the user the structure used and anything that could not be sourced.
