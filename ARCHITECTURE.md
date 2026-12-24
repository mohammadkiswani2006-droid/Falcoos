# Architecture

```
Browser (client/)  React + TypeScript: pages only
      │  /api, login cookie
Api        server/src/SmartAdvisor.Api       login, roles, JSON shapes
Business   server/src/SmartAdvisor.Business  every rule and every decision
Data       server/src/SmartAdvisor.Data      SQLite through EF Core
```

`Api` cannot see `Data`: the project reference is hidden, so every request goes through `Business`.

## Main decisions

**No AI model.** Codes, grades, rules and quotes must be exact, and the same request must give the same result. Plain code does this and can be tested. It also means that a name or a university number never reaches a model, and that text inside a file or a request has no power: it is only data.

**The server decides, the browser shows.** The student is always the one in the login cookie, never an id sent by the browser. Another student's schedule returns 403. The advisor gets only the schedules sent for review (article 18). A schedule to save is sent as section numbers and is checked again on the server.

**Files are kept as uploaded.** The catalog, timetable and guide are stored as they are and read again when needed. Columns are found by name, so a new term needs no code change. A swapped file is recognised by its columns and refused. A bad row is left out and reported with its line number.

**Quotes come from the guide in use.** The code holds only an article number and a few words that point to a sentence. The sentence shown is always copied from the uploaded guide.

## How the main parts work

| Part | How |
|---|---|
| Plan reading (`Import`) | PdfPig gives the words of a PDF. For an image, the table lines are found, and Tesseract reads each cell at two sizes. |
| Matching (`Matching`) | A course is matched by code, then by name. An unclear code, grade or hour, or a total that differs from the printed one, becomes a question. The plan is checked again if the catalog changes. |
| Rules (`Rules`) | One validator for R1 to R9, used for course advice, for schedules and before saving. |
| Schedules (`Scheduling`) | The request is split into conditions and preferences. A search in a fixed order tries the hours that were asked first, keeps all conditions and as many preferences as possible, and says why something was not possible. |
| Guide questions (`Guide`) | Finds articles by the words of the question, after making Arabic spellings equal. English words are looked up through a short word list. A weak match gives "no answer". |
| What if (`Services/WhatIf.cs`) | Changes a copy of the record and calculates the GPA and the waiting courses again. The effect on graduation is a rough estimate. |

## What is stored

Courses, grades, GPA, hours and saved schedules, under an account id. The name, the university number and the plan file itself are not stored. A student can delete the plan, which also deletes the schedules.

The demo accounts are in `appsettings.json`. A real university would use its own sign-in.
