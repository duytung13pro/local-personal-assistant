# Local Personal Assistant

A Windows desktop app for your day (planner, calendar, checklist) with a built-in **multi-model AI team**:
**ChatGPT plans and reviews, local models on your PC do the work, several at the same time.**

![Chat with the head chef](docs/chat.png)

## What it does

- **Planner** — three day columns of tasks plus an hourly schedule for the selected day.
- **Calendar** — month grid with events and due tasks; side panel for the selected day.
- **Checklist** — search (title and pages) with status / priority / due filters. Click a task to open it as a page
  (Markdown + LaTeX, same editor as Notes) with its title, done, due date and priority on top; on a wide window the list
  stays beside the page, on a narrow one the page fills the view (Esc or Back returns). `- [ ]` lines in a page are steps:
  the row shows progress (2/5) and the next open step, ticking a box in the preview ticks it in the text, and when all
  steps are done the page offers to mark the task complete. Rows with a page show a page icon and its first line.
- **Notes** — Markdown notes with LaTeX math, a CodeMirror editor and a live preview (Write / Split / Read).
  Math is rendered by KaTeX: `$…$` and `\(…\)` inline, `$$…$$` and `\[…\]` display, and bare environments
  (`\begin{align}`, `equation`, `gather`, `alignat`, `cases`, matrices, `CD`). Numbered environments count through
  the whole note and support `\label` / `\eqref` / `\ref`; `\newcommand` carries to later formulas; `\ce{}` for
  chemistry. Type `\` for LaTeX completions (Tab moves between blanks). Ctrl+B / Ctrl+I / Ctrl+K, Ctrl+M inline math,
  Ctrl+Shift+M display math, Ctrl+F find. Tables, checklists, code blocks. Autosaves; pin notes; delete is undoable;
  while you type, the preview centers on the line you are editing; scrolling the editor scrolls the preview;
  import `.md` files with the Import button or by dragging them onto the Notes view (several at once; a file with no heading gets its file name as the title, YAML front matter is
  kept but hidden), export to `.md` or PDF (same rendering). Copying rendered math copies its LaTeX. Notes never go to any AI model.
- **AI Workspace → Chat** — talk to your **head chef** (local `qwen3:30b`). For each message it decides, in 1–3 s:
  answer itself (quick things) · use your **planner** (read/add/move/complete tasks and events, locally only; those replies
  never reach cloud models) · hand it to **one** model · or **split** it into sub-tasks that run in parallel and merge
  the results (prep on local "apprentices", the main dish on a stronger "lead"). `@codex`, `@claude`, `@chatgpt`, `@qwen`,
  `@coder`, `@gpt-oss`, `@fast`, `@claude-chat` pick a model yourself; **`@team`** makes the head chef split the job
  across several models. Enter sends, Shift+Enter adds a line. Every answer shows why it was routed, has
  "Try with…" to compare models, and a Stop button. Cloud steps wait for **Review & send**; a counter shows today's
  cloud calls. Replies stream and follow your language (English/Vietnamese). One thread per project; local models see
  the last 10 messages plus a running summary kept locally, cloud models only the last 4. Chat sub-tasks also appear
  on the Team plan board.
  - In a split job, file-writing tasks run one after another (each builds on the last), a review waits for the build
    and gets the real files, and builders/reviewers report back to the head chef in **≤10 lines** (their full output
    stays on the Team plan board). Text parts (an itinerary, an email) are passed whole.
  - **Handover notes:** when Qwen Coder's memory (32K context) is ~70% full, it writes a ≤10-line note (done / left /
    names to keep) and a fresh session continues from it — up to 3 times per task.
- **Projects** — rename with the pencil (or double-click); **Edit project** opens the Brief. New projects open on the Brief.
- **AI Workspace → Team plan** — write a brief, then:
  1. **Plan with ChatGPT** → ChatGPT splits the brief into tasks, assigns each to a worker and sets dependencies.
  2. **Run all** → tasks run on local models; tasks that don't depend on each other run **in parallel** (default up to 3).
  3. **Review with ChatGPT** → ChatGPT checks the results and the files, and adds follow-up tasks if needed.
- **Activity** — every agent run with its output. **Connections** — which workers are ready, model per worker,
  on/off switches, "Warm up models".
- Undo (Ctrl+Z) for completing/reopening and deleting tasks and events. Ctrl+N new task, Ctrl+F search, Ctrl+1–7 views.
- Hide/show panels (remembered): the main sidebar with the footer button or Ctrl+\; the Notes list and the
  AI Workspace project list sit on the right and fold away with the panel button at the end of their toolbar.

## The team

| Worker | Default model | Job | Runs |
|---|---|---|---|
| **ChatGPT** | your ChatGPT plan via the Codex CLI | Team plan: plans and reviews. Chat: hard questions | cloud, read-only, you approve each send |
| **Qwen Coder** | `qwen3-coder:30b` | writes and edits files in the project folder | local |
| **Qwen** | `qwen3:30b` | specs, drafts, reasoning about sub-problems | local |
| **Qwen Fast** | `qwen3:4b-instruct` | extraction, reformatting, short summaries | local |
| **GPT-OSS** | `gpt-oss:20b` | second opinions, checking logic and text | local |
| **Codex** | your ChatGPT plan via the Codex CLI | multi-file code changes in the project folder | cloud, sandboxed, you approve each send |
| **Claude Code** | your Claude Pro via Claude Code | larger builds and UI work in the project folder | cloud, you approve each send |
| **Claude** | your Claude Pro, no tools | polished writing and analysis | cloud, you approve each send |

If ChatGPT is unavailable, the strongest local model plans with the same instructions; if that fails, a fixed
plan is used (spec ∥ test cases → build → check).

**Safety:** the local coder can only list, read and write files inside its project folder through tools the
app implements (no shell, no network, no running code). ChatGPT runs read-only. API-key environment variables
are removed for cloud CLIs, so only your subscriptions are used, never pay-per-use API billing. Calendar and
checklist data are never sent to any model.

## Requirements

- Windows 10/11, [Node.js](https://nodejs.org) 22+ (24 recommended)
- [Ollama](https://ollama.com) with the models you want:
  `ollama pull qwen3-coder:30b`, `ollama pull qwen3:30b`, `ollama pull qwen3:4b-instruct`, `ollama pull gpt-oss:20b`
  (about 52 GB together; the 30B models need ~20 GB of memory each while loaded)
- For ChatGPT planning: the ChatGPT **Codex** app or `npm install -g @openai/codex`, signed in with `codex login`
  (the app also finds the copy bundled with the Codex desktop app)
- Optional: Claude Code (`claude auth login`)

## Run

    npm install
    npm start            # build and open the app (or double-click "Personal Assistant.cmd")
    npm test             # 18 automated tests
    npm run typecheck
    npm run shot         # render every view to data\screenshots\*.png

**Start menu / taskbar:** `npm run shortcut` adds "Local Personal Assistant" to the Start menu (add `-- --desktop`
for a Desktop shortcut too). Right-click it > Pin to taskbar. Run it again after moving the folder.

Data lives in `data\` next to the app (`PA_DATA_DIR` overrides). `PA_MAX_PARALLEL` sets how many workers run at
once (default 3). Connections → "Import from old app" copies tasks/events/projects from the earlier tkinter
version's database, opened read-only.

## Stack

Electron 45 (Node 24) · React 19 · TypeScript · Vite 8 · Tailwind CSS 4 · Motion · lucide icons ·
SQLite via Electron's built-in `node:sqlite` (no native modules) · Notes: markdown-it, KaTeX, CodeMirror 6.

```
src/main/        Electron main process
  db.ts          storage, undo journal, steps with dependencies, import
  providers.ts   Ollama (node:http, keep-alive), Codex/ChatGPT and Claude CLIs, status checks
  localcoder.ts  file-tool agent loop for local coding models (incl. qwen3-coder's text tool calls)
  orchestrator.ts planner/reviewer prompts, plan parsing, dependency waves, fallback plan
  main.ts        window, IPC, the parallel scheduler
src/renderer/    React UI (App shell, design system in ui.tsx, one file per view)
src/shared/      types, workers, dates, filters, markdown (Markdown + KaTeX for notes) — pure, tested
tests/           node:test suite
```

Design follows Emil Kowalski's design-engineering notes: instant view switches (views stay mounted), press
feedback on buttons, short ease-out dialogs and toasts, visible focus rings, reduced-motion respected.

## Notes

- The first use of a 30B model loads it from disk (minutes on a hard drive); it then stays in memory for
  30 minutes. Use **Warm up models** before a session.
- Codex's own `--oss` mode hung on Windows in testing, so local coding uses the app's own tool loop instead.
- See `AGENTS.md` for the rules AI agents follow when working on this repository.
