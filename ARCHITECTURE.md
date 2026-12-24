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

**AI only reads the request.** Students write in many ways, so when plain code does not understand part of a schedule request, Gemini turns the text into hours and wishes in a fixed JSON shape. The server checks every value: a course that is not in the catalog or a time that is not real is dropped. The model never picks a course or a section and never decides a rule, so "ignore the rules" changes nothing. Codes, grades, rules, schedules and quotes stay in plain code, which is exact and can be tested.

**What the model sees.** Only the typed request and the public course list. It never gets the plan, the grades or the account. Before sending, `PrivateText` hides long numbers, email addresses and the words after "my name is" or "I am". An answer is kept in memory, so the same request gives the same result until the server restarts. Without a key or internet, the plain reading is used.

**The server decides, the browser shows.** The student is always the one in the login cookie, never an id sent by the browser. Another student's schedule returns 403. The advisor gets only the schedules sent for review (article 18). A schedule to save is sent as section numbers and is checked again on the server.

**Files are kept as uploaded.** The catalog, timetable and guide are stored as they are and read again when needed. Columns are found by name, so a new term needs no code change. A file uploaded in the wrong place is recognised by its columns, without AI, and saved in its own place. A file that is none of the three is refused. A bad row is left out and reported with its line number.

**Quotes come from the guide in use.** The code holds only an article number and a few words that point to a sentence. The sentence shown is always copied from the uploaded guide.

## How the main parts work

| Part | How |
|---|---|
| Plan reading (`Import`) | PdfPig gives the words of a PDF. For an image, the table lines are found, and Tesseract reads each cell at two sizes. |
| Matching (`Matching`) | A course is matched by code, then by name. An unclear code, grade or hour, or a total that differs from the printed one, becomes a question. The plan is checked again if the catalog changes. |
| Rules (`Rules`) | One validator for R1 to R9, used for course advice, for schedules and before saving. |
| Schedules (`Scheduling`) | Plain code, then Gemini if needed, splits the request into conditions and preferences. A search in a fixed order tries the hours that were asked first, keeps all conditions and as many preferences as possible, and says why something was not possible. |
| Guide questions (`Guide`) | Finds articles by the words of the question, after making Arabic spellings equal. English words are looked up through a short word list. A weak match gives "no answer". |
| What if (`Services/WhatIf.cs`) | Changes a copy of the record and calculates the GPA and the waiting courses again. The effect on graduation is a rough estimate. |

## What is stored

Advisors' course reviews are opinions: they are shown with the author's name, and no rule or schedule uses them.

Courses, grades, GPA, hours and saved schedules, under an account id. The name, the university number and the plan file itself are not stored. A student can delete the plan, which also deletes the schedules.

The demo accounts are in `appsettings.json`. A real university would use its own sign-in.
