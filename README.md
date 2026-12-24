# Falcoos · Smart Registration Advisor (المرشد الذكي للتسجيل)

Smart academic registration advisor for **Northfield University** (fictional), built with **React + TypeScript + Vite + Tailwind CSS**. Reads a student's study plan (PDF or scanned PNG/JPG image), verifies courses and grades against the catalog without guessing, understands natural-language schedule requests in **Arabic** and **English**, and suggests clash-free schedules that satisfy all nine registration rules (`R1–R9`) with verbatim citations from `registration-guide.md`.

> **Advisory Only (Article 19):** The system suggests schedules and explains rules with exact sources. It never registers a student in any course, requires zero API keys, and sends **0 bytes** of personal data to external AI models.

---

## Run the Project (3 Steps)

1. **Install frontend dependencies** (also copies local `pdf.js` & `tesseract.js` workers automatically):
   ```bash
   cd client && npm install
   ```
2. **Start the frontend development server**:
   ```bash
   npm run dev
   ```
3. **Open the app** in your browser at `http://localhost:5173`.

*(Optional)* Run the backend (.NET API) from `server/`:
```bash
cd server && dotnet run --project src/SmartAdvisor.Api
```

*(Optional)* Run the automated verification suite across `s1001-plan.pdf`, `s1002-plan.pdf`, `report-sample/`, Arabic/English Q&A, and adversarial traps:
```bash
cd client && npm run test:engine
```

---

## Journeys Covered

| Journey | Route | Highlights |
|---|---|---|
| **1. Upload the Data** | `/admin` | Upload any valid `catalog.csv`, `timetable.csv`, or `registration-guide.md` with no code change; swapped/malformed files are rejected with clear bilingual diagnostics. Switch between **Case 1 (Main 2026-2)** and **Case 2 (`report-sample`)** in one click. |
| **2. Upload Study Plan** | `/plan` | Extracts courses & grades from Arabic RTL PDFs (`pdf.js`) and scanned table images (`tesseract.js` + canvas grid-line cleaner). Redacts student name & university ID on ingestion, asks questions for `O/0` fuzzy codes, `أ+`, `تدرس/هـ`, unreadable grades, or GPA/hour discrepancies, and locks confirmation until every question is answered. |
| **3. What Can I Take?** | `/eligible` | Classifies every catalog course (`Allowed`, `Conditional on IP prerequisite`, `Not Allowed`, `In Progress`, `Completed`) with explicit rule tags (`R1–R9`, `REQ`) and verbatim guide quotes. |
| **4. Build My Schedule** | `/schedule` | Understands Arabic & English requests, separates **Conditions** from **Preferences**, refuses prompt-injection / rule-breaking commands (e.g. `24 hours`), and generates up to **3** deterministic schedules with visual weekly grids and verbatim guide quotes. |
| **Ask the Guide** | `/qa` | Bilingual Q&A handling Arabic spelling variants (`الإنذار`/`الانذار`, `مادة`/`ماده`), English queries, and strict refusal on out-of-scope questions (`«وين موقف الباصات؟»` / `"Where is the bus stop?"`). |
| **Extra: What If?** | `/what-if` | Simulates failing (`F`), postponing, or earning a target grade in any course (e.g. *Databases*), computing exact GPA/probation impact, corequisite impact, and the full transitive prerequisite chain. |
| **Extra: Union Advisor** | `/advisor` | Optional advisory review per Article 18 (mandatory approval only above 18 credits with GPA ≥ 3.0). Unsubmitted schedules remain hidden; `/schedule/:id` enforces per-student access control (`403` across sessions). |
