# Falcoos · المرشد الذكي للتسجيل

A registration advisor for Northfield University (fictional). A student uploads a study plan, sees which courses are allowed and why, and gets up to three schedules that keep all nine rules, each with a sentence quoted from the registration guide.

It only advises. It never registers a student in a course (article 19). It uses no AI service and needs no API key.

## Run it

Needs Windows, the [.NET 10 SDK](https://dotnet.microsoft.com/download) and [Node.js 20+](https://nodejs.org).

1. Start the server, and leave it running:
   ```
   dotnet run --project server/src/SmartAdvisor.Api
   ```
2. In a second terminal, install and start the website:
   ```
   cd client
   npm install
   npm run dev
   ```
3. Open http://localhost:5173 and sign in with a demo account.

| User name | Password | Role |
|---|---|---|
| `student-a` | `demo-a101` | Student |
| `student-b` | `demo-b202` | Student |
| `admin` | `demo-admin` | Registration admin |
| `advisor` | `demo-advisor` | Student union advisor |

These accounts are invented and only for the demo. They are in `server/src/SmartAdvisor.Api/appsettings.json`.

Tests: `dotnet test server`

## What to try

| Page | Who | What it does |
|---|---|---|
| `/admin` | Admin | Uploads the catalog, the timetable and the guide. A wrong or swapped file is refused, and the data in use stays. |
| `/plan` | Student | Reads a PDF, PNG or JPG plan. Anything unclear becomes a question, and nothing is used before the student confirms. |
| `/eligible` | Student | Every course with its status, reason and source. |
| `/schedule` | Student | Reads a request in Arabic or English, shows what was understood, and suggests up to three schedules. |
| `/what-if` | Student | What happens after failing or postponing a course. |
| `/qa` | Everyone | Answers from the guide, or says that the guide has no answer. |
| `/advisor` | Advisor | Reviews only the schedules that students sent. |

The sample plans are offered as buttons on `/plan`. For `report-sample`, the admin first switches the data on `/admin`.

## Known limits

- Reading images uses a Tesseract package with Windows files only. PDF plans do not need it.
- Rule messages come from the server in Arabic, also when the site is shown in English.
- A very small or blurred photo can be rejected, or some grades become questions.
