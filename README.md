# Soft Skills NPTEL Quiz

A practice quiz for the NPTEL Soft Skills course (noc26_hs249). It has all 225 questions from the Week 0–8 assignments, with answers and explanations.

## Features

- **Shuffled quizzes.** Every new quiz has all the questions in a new random order.
- **Instant feedback.** After Submit you see right/wrong and the explanation.
- **NPTEL marking.** Multi-answer questions give partial marks if you pick only correct options. Any wrong pick scores 0.
- **Resume.** An unfinished quiz picks up where you left off.
- **Flagging.** Flag questions to revise later. The Flagged page lists them by week and lets you practise only those.
- **History.** Past quizzes stay with their scores and a per-week breakdown.
- **Backup.** Export and Import move your progress between browsers.

## Run it

Open `index.html` in any modern browser. No install or build step needed.

Or serve it locally (needs Node.js and Python 3, nothing to install):

```sh
npm run dev
```

Then open http://localhost:8765, or `http://<this machine's IP>:8765` from another device. It listens on all network addresses. Set `PORT` to use another port, or `HOST=127.0.0.1` to keep it local only:

```sh
PORT=3000 npm run dev
```

Works on phones, tablets and laptops. On iPhone, Share → Add to Home Screen opens it full screen like an app.

Progress is saved in the browser (localStorage), so each browser or device keeps its own history.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `app.js`, `style.css` | The app |
| `questions.js` | The question bank |
| `icon.png` | Home Screen and tab icon |
| `shared-flags.js` | Questions pre-flagged for revision, added to the Flagged page on first load |
| `package.json` | `npm run dev` script (no dependencies) |
| `build_questions.py` | Extracts the questions from the assignment and solution PDFs |

## Rebuilding the question bank

Needs `pdftotext` (from Poppler).

```sh
python3 build_questions.py "<course folder>" questions.json
{ echo "// Generated from NPTEL Soft Skills (noc26_hs249) assignment PDFs"; printf "window.QUESTIONS = "; cat questions.json; echo ";"; } > questions.js
```

The course folder must contain `Assignments (with Answers)/` and `Assignment Solutions/`.
