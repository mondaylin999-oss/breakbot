# BreakBot

Agentic edge-case and test generator for student web projects. Built for the BuildAndBreak India idea: paste a form spec or load the bundled Campus Club Signup demo, watch the agent trace, then download Playwright tests and a ranked break report.

BreakBot tests **your own** local app. Live checks only run against `localhost` / `127.0.0.1`. The zip includes a deliberately loose demo form at `/demo`.

## Requirements

- Node.js 22 or newer (uses built-in `node:sqlite`)
- npm

No paid services. No API key is required.

## Run

```bash
cd breakbot
npm install
npm run build
npm start
```

Open [http://127.0.0.1:7107](http://127.0.0.1:7107).

The bundled demo form is at [http://127.0.0.1:7107/demo](http://127.0.0.1:7107/demo).

On first start the app creates `data/breakbot.db` and seeds two sample projects plus saved reports.

## Demo workflow

1. Click **Load bundled demo**.
2. Click **Run BreakBot**.
3. Read the agent trace: understand inputs → generate edge cases → create tests → run safe checks → summarize.
4. Review findings ranked by severity, with fix suggestions.
5. Download the Playwright file and the checklist.
6. Open **History** to revisit seeded and new reports.

You can also paste a field list such as:

```text
Lab booking form
Student ID (text, required, min 6)
Date (date, required)
Hours (number, required, min 1, max 4)
Purpose (textarea, required, max 200)
```

## Optional LLM

If one of these environment variables is set, BreakBot asks the model for extra validation notes and cases. If the call fails, it falls back to the offline rules.

```bash
export GROQ_API_KEY=your_key_here
# or GEMINI_API_KEY / OPENAI_API_KEY
npm start
```

Never commit a real key. `.env.example` lists the variable names only.

## Reset demo data

```bash
npm run seed
```

Stop the server first if the database file is locked, then start again.

## Scripts

| Command | What it does |
|---|---|
| `npm install` | Install server and frontend dependencies |
| `npm run build` | Build the React UI into `client/dist` |
| `npm start` | Build if needed, then serve UI + API on port 7107 |
| `npm run seed` | Reset and reload seeded projects |
| `npm run dev` | API only (use with the Vite client) |
| `npm run dev:client` | Vite dev server on port 5177 |

## Idea PDF

- `idea.pdf` — Round 1 structured idea
- `docs/idea.md` — source for the PDF

## Safety

Live probing is limited to a local URL you control. BreakBot generates validation and robustness checks (empty input, length, Unicode, Burmese text, negative numbers, repeated submits). It does not scan remote sites.

## GitHub Pages demo

The docs/ folder is a static copy of this app for GitHub Pages. It runs entirely in the browser. There is no Node or Python server on Pages.

The original server behavior is included in docs/static-api.js, with the seeded demo data. Requests the app would send to /api are handled in the page. Changes that the original app saved on the server are stored in this browser's localStorage, so they stay after a reload on the same browser and are not shared with anyone else. Asset paths are relative, so the demo works from https://mondaylin999-oss.github.io/breakbot/docs/.

To publish it, set GitHub Pages to deploy from the main branch and the /docs folder. After UI changes, run `npm run build:pages` to refresh the static files in `docs/` while keeping `docs/static-api.js` and `docs/.nojekyll`. To try it locally, serve this repository folder with any static file server and open `/docs/` (the live site is served at `/breakbot/`). Opening docs/index.html directly from disk may not load the scripts.

The source app at the repository root is unchanged and still runs with its own local server, as described above.
