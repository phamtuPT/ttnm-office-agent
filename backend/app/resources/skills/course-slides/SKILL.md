---
name: course-slides
title: Bài giảng & kịch bản nói
description: Chuyển tài liệu hoặc giáo án thành dàn ý slide, dựng bộ slide khóa học đầy đủ với ý chính trên mỗi slide và kịch bản giảng dạy trong ghi chú thuyết trình.
kinds: [pptx]
---
# Bài giảng & kịch bản nói (Course slides)

Turn a handout, lecture outline, or curriculum into teaching slides with full speaker scripts using `pptx_inspect`, `pptx_create_presentation`, `pptx_add_slide`, `pptx_set_text`, `pptx_set_notes`, `pptx_add_table`, `pptx_check_layout`, and `render_pages`.

## Workflow

1. Confirm audience, session duration/slide budget (~1 slide per 2–3 minutes), and whether interactive exercise/discussion slides are desired.
2. Structure: Cover -> Learning Objectives -> Lead-in -> Knowledge Blocks (concept -> worked example -> exercise) -> Recap (1-to-1 matching objectives) -> Further reading / Closing. Present the outline first if key scope is missing; otherwise build cleanly.
3. Build slides and speaker notes:
   - Slides show concise keywords and distilled bullets (max 4 bullets, ~8 words each; split worked-example question vs solution across slides; never dump raw handout paragraphs).
   - Alternate visual variety: avoid 3 dense text-only slides in a row (mix tables, shapes, diagrams, examples, or interactive prompts).
   - Speaker notes (`pptx_set_notes`): write 60–150 words per content slide in spoken teaching style ("Chúng ta hãy xem...", expected answers/follow-ups for interactive slides, transition sentence, and estimated timing e.g. "~2 phút").
4. Check layout (`pptx_check_layout`) to eliminate overflow and tell the user how the slide pacing matches the session duration.
