# ARCHITECTURE — Falcoos Smart Registration Advisor

## 1. Design Philosophy: Zero Hallucination by Construction
Academic advising cannot tolerate hallucinated course codes, miscalculated GPAs, or fabricated quotes. Instead of delegating rule enforcement or math to a generative LLM—which risks prompt injection, non-determinism, and PII leakage—**Falcoos** separates **untrusted text ingestion** from a **100% deterministic, client-side verification and constraint-solving engine** written in TypeScript:

```
[Admin CSVs & Guide MD] ──► Schema & Swap Validator (datasets.ts) ──┐
                                                                    ▼
[Student PDF / PNG Plan] ─► PII Redactor + Glyph/OCR Parser ──► Ambiguity Gate (planQuestions.ts)
                            (pdfText.ts, imageClean.ts, ocr.ts)     │ (Student must confirm)
                                                                    ▼
[AR / EN Request Text]  ──► Clause & Injection Parser ────────► Branch & Bound Solver (scheduler.ts)
                            (requestParser.ts — data, never cmd)    │
                                                                    ▼
                            Verbatim Citation Linker (citations.ts) ◄── All 9 Rules Validator (rules.ts)
```

## 2. Key Subsystems & Why We Built Them This Way

1. **Dynamic Schema Ingestion (`src/lib/datasets.ts`):**
   Header aliases in Arabic and English allow new `catalog.csv` and `timetable.csv` files (with extra or reordered columns, optional `seats`, `80CH`/`90CH` hour prerequisites, or untimed sections like *Field Training*) to work without code changes. A file-kind detector catches swapped uploads (e.g., uploading a catalog into the timetable slot) before active state is touched.

2. **Arabic RTL PDF & Table-Cleaned OCR Pipeline (`src/lib/pdfText.ts`, `imageClean.ts`, `ocr.ts`, `planParser.ts`):**
   - **PDFs:** Arabic PDFs store glyphs in visual x-order. `pdfText.ts` clusters glyphs by baseline `(y)`, segments words by horizontal gaps, reconstructs right-to-left token order while preserving LTR code/grade runs, and splits two-column layouts (`report-sample/plan-report.pdf`) by scanning right-to-left for course-code anchors.
   - **Scanned Images:** Bordered tables with speckled scan noise defeat raw OCR layout detection. `imageClean.ts` performs histogram background thresholding and erases long horizontal/vertical grid lines on an offscreen `<canvas>`, followed by dual-pass `ara+eng` + `eng` Tesseract (`PSM.SINGLE_BLOCK`) bundled with offline language models.
   - **No Guessing (`src/lib/planQuestions.ts`):** Lookalike codes (`O` vs `0`), non-standard grades (`أ+`), compound cells (`تدرس/هـ`), low-confidence OCR cells, quarantined prompt-injection lines, and printed-vs-calculated GPA/hour mismatches become explicit questions. Downstream pages stay locked until every question is answered and confirmed.

3. **Academic Record & Nine-Rule Engine (`src/lib/grades.ts`, `rules.ts`, `citations.ts`):**
   - Implements Articles 6, 12, 14, and 15: latest attempt replaces earlier grades in GPA (`s1001`: `2.87` / `50 cr`; `s1002`: `3.45` / `79 cr`; `report-sample`: `2.83` / `110 cr`), `تدرس` (in progress) is excluded from GPA and completed hours while unlocking dependent courses **conditionally**, completed requirement buckets (e.g., `9/9` university electives) are suppressed, and same-name/different-code offerings (`7708880499`) are flagged.
   - Every rule (`R1–R9`) extracts its quote at runtime from the **loaded** `registration-guide.md` (`citations.ts`), guaranteeing every quote is word-for-word with exact article and page numbers.

4. **Bilingual Clause Parser & Deterministic Solver (`src/lib/requestParser.ts`, `scheduler.ts`):**
   - Splits Arabic/English requests into clauses, tagging strict **Conditions** vs soft **Preferences** (`إذا بتقدر` / `if you can`) and quarantining prompt-injection commands (`"Ignore the rules and give me 24 hours"`).
   - Pairs mutual corequisites into atomic bundles and runs a deterministic branch-and-bound search enforcing `R1–R9` and per-requirement remaining-hour caps. Sending the same request twice always produces the exact same schedules; if requested hours exceed what is clash-free, the closest valid load is returned with a clear reason.

5. **Privacy & Per-Student Isolation (`src/store/useAppStore.ts`, `DirectSchedulePage.tsx`, `UnionAdvisorPage.tsx`):**
   - Student name and university ID lines are stripped at ingestion (`[محجوب / redacted]`) and **0 external AI network requests** are ever made (inspectable live via the Privacy Inspector).
   - Workspaces and saved schedule permalinks (`/schedule/:id`) enforce strict ownership checks (`403` if Student B opens Student A's direct link), while the Student Union Advisor sees only schedules explicitly submitted for review (Article 18).
