// Notes: Markdown + LaTeX notes with a CodeMirror editor and a live KaTeX preview. Everything stays local.
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { FileDown, FileText, FileUp, NotebookPen, PanelRightClose, PanelRightOpen, Pin, PinOff, Plus, Search, Trash2 } from "lucide-react";
import type { Note } from "../../shared/types";
import { fmtShort, today } from "../../shared/dates";
import { api, attempt, cx, toast, undoLast, useData, useToggle } from "../lib";
import { Button, IconButton, inputCls } from "../ui";
import { FormatTools, ModeSwitch, PagePanes, SaveStatus, Sep, useMode, usePage, type Mode } from "../MarkdownPage";

type Imported = { ids: string[]; skipped: string[] };
const DROPPABLE = /\.(md|markdown|mdown|txt)$/i;

const SAMPLE = String.raw`# Welcome to Notes

Write **Markdown** with LaTeX math. Inline: $e^{i\pi} + 1 = 0$, or \(a^2 + b^2 = c^2\).

Display math goes between double dollars:

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

Numbered environments count through the whole note, and you can refer to them:

\begin{align}
\nabla \cdot \mathbf{E} &= \frac{\rho}{\varepsilon_0} \label{eq:gauss} \\
\nabla \times \mathbf{B} &= \mu_0 \mathbf{J} + \mu_0 \varepsilon_0 \frac{\partial \mathbf{E}}{\partial t}
\end{align}

Gauss's law is \eqref{eq:gauss}.

Define your own commands once: $\newcommand{\RR}{\mathbb{R}}$ then use them, $f : \RR^n \to \RR$.

| Matrix | Determinant |
|---|---|
| $\begin{pmatrix} a & b \\ c & d \end{pmatrix}$ | $ad - bc$ |

- [x] Chemistry works too: $\ce{2H2 + O2 -> 2H2O}$
- [ ] Type \ in the editor for LaTeX completions (Tab jumps between the blanks)

Shortcuts: Ctrl+B bold · Ctrl+I italic · Ctrl+M inline math · Ctrl+Shift+M display math · Ctrl+F find.
`;

function when(isoTs: string): string {
  const d = isoTs.slice(0, 10);
  const local = new Date(isoTs);
  if (d === today()) return local.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return fmtShort(`${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`);
}
const snippet = (n: Note) => n.body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(1, 3).join(" ")
  .replace(/[#*_`>$\\]/g, "").slice(0, 90);

export function Notes() {
  const [notes] = useData(() => api.listNotes(), [], ["notes"]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useMode("notes:mode");

  const [listOpen, toggleList] = useToggle("ui:notes-list");
  const list = notes ?? [];
  const current = list.find((n) => n.id === selected) ?? null;
  const showList = listOpen || !current; // with no note open, the list is the page
  const fresh = useRef<string | null>(null); // a note just created here that the list may not have caught up with yet
  const open = (id: string) => { fresh.current = id; setSelected(id); setQuery(""); };
  useEffect(() => { // keep a valid selection: first note when nothing (or a deleted note) is selected
    if (!notes) return;
    if (selected && notes.some((n) => n.id === selected)) { if (fresh.current === selected) fresh.current = null; return; }
    if (selected && fresh.current === selected) return; // wait for the refreshed list
    setSelected(notes[0]?.id ?? null);
  }, [notes, selected]);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return list.filter((n) => words.every((w) => n.body.toLowerCase().includes(w)));
  }, [list, query]);

  const create = async (body = "") => {
    let made: Note | undefined;
    if (await attempt(async () => { made = await api.createNote(body); })) open(made!.id);
  };
  const importFiles = (pick: () => Promise<Imported>) => async () => {
    let res: Imported | undefined;
    if (!(await attempt(async () => { res = await pick(); })) || !res) return;
    const { ids, skipped } = res;
    if (ids.length) open(ids[ids.length - 1]);
    const done = ids.length ? `Imported ${ids.length} note${ids.length === 1 ? "" : "s"}.` : "";
    if (skipped.length) toast.error(`${done} Couldn't import ${skipped.slice(0, 3).join(", ")}${skipped.length > 3 ? ` and ${skipped.length - 3} more` : ""}.`.trim());
    else if (ids.length > 1) toast.info(done);
  };
  const pickFiles = importFiles(() => api.importNotes());

  // Drop .md files anywhere on the Notes view (editor included) to add each as a new note.
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const onDragEnter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setDragging(true); };
  const onDragLeave = (e: DragEvent) => { if (!hasFiles(e)) return; if (--depth.current <= 0) { depth.current = 0; setDragging(false); } };
  const onDragOver = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "copy"; };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation(); // keep the editor from pasting the file into the open note
    depth.current = 0;
    setDragging(false);
    const files = [...e.dataTransfer.files];
    void importFiles(() => Promise.all(files.map(async (f) => ({
      name: f.name,
      text: DROPPABLE.test(f.name) && f.size <= 8_000_000 ? await f.text() : "", // others are reported as skipped
    }))).then((list) => api.importNoteTexts(list)))();
  };

  return (
    <div className={cx("relative grid h-full grid-rows-[minmax(0,1fr)]", showList ? "grid-cols-[1fr_268px]" : "grid-cols-[1fr]")}
      onDragEnterCapture={onDragEnter} onDragLeaveCapture={onDragLeave} onDragOverCapture={onDragOver} onDropCapture={onDrop}>
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-[rgba(250,250,248,0.92)]">
          <div className="text-center">
            <FileUp size={26} className="mx-auto text-accent-ink" />
            <p className="mt-2 text-[15px] font-semibold">Drop to add as new notes</p>
            <p className="mt-0.5 text-[13px] text-muted">.md, .markdown or .txt — one note per file</p>
          </div>
        </div>
      )}
      {current ? <NoteEditor key={current.id} note={current} mode={mode} setMode={setMode}
        listOpen={listOpen} toggleList={toggleList} onNew={() => void create()} />
        : !notes ? <div /> : (
          <div className="grid place-items-center">
            <div className="max-w-[360px] text-center">
              <NotebookPen size={28} className="mx-auto text-faint" />
              <h2 className="mt-3 text-[17px] font-semibold">Notes with real math</h2>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">Markdown plus LaTeX: $…$, $$…$$, align, matrices,
                numbered equations with \eqref, and \newcommand. Notes stay on this computer.</p>
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="primary" icon={<Plus size={15} />} onClick={() => void create()}>New note</Button>
                <Button icon={<FileUp size={15} />} onClick={() => void pickFiles()}>Import .md</Button>
                <Button onClick={() => void create(SAMPLE)}>Open a sample</Button>
              </div>
            </div>
          </div>
        )}

      <aside hidden={!showList} className="flex min-h-0 flex-col border-l border-line bg-[#fafaf8]">
        <header className="flex items-center gap-2 px-4 pt-4 pb-3">
          <h1 className="text-[22px] font-semibold">Notes</h1>
          <IconButton label="Import Markdown files" className="ml-auto" onClick={() => void pickFiles()}><FileUp size={15} /></IconButton>
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => void create()}>New</Button>
        </header>
        <div className="relative px-3 pb-2">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-6 -translate-y-1/2 text-faint" />
          <input className={cx(inputCls, "h-8 pl-8 text-[13px]")} placeholder="Search notes" value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" role="listbox" aria-label="Notes">
          {notes && shown.length === 0 && (
            <p className="px-3 py-6 text-center text-[13px] text-faint">{list.length ? "No notes match." : "No notes yet."}</p>)}
          {shown.map((n) => (
            <button key={n.id} type="button" role="option" aria-selected={n.id === selected} onClick={() => setSelected(n.id)}
              className={cx("mb-0.5 flex w-full flex-col rounded-lg px-3 py-2 text-left transition-colors duration-100",
                n.id === selected ? "bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06),0_0_0_1px_rgba(0,0,0,0.04)]" : "hover:bg-hover")}>
              <span className="flex items-center gap-1.5">
                {n.pinned && <Pin size={11} className="shrink-0 text-accent-ink" aria-label="Pinned" />}
                <span className={cx("min-w-0 flex-1 truncate text-[13.5px]", n.id === selected && "font-semibold")}>{n.title}</span>
                <span className="shrink-0 text-[11.5px] text-faint">{when(n.updated)}</span>
              </span>
              {snippet(n) && <span className="mt-0.5 truncate text-[12px] text-muted">{snippet(n)}</span>}
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}

function NoteEditor({ note, mode, setMode, listOpen, toggleList, onNew }: {
  note: Note; mode: Mode; setMode: (m: Mode) => void; listOpen: boolean; toggleList: () => void; onNew: () => void;
}) {
  const page = usePage(note.body, (body) => api.updateNote(note.id, { body }));
  const { flush } = page;
  const togglePin = () => void attempt(() => api.updateNote(note.id, { pinned: !note.pinned }));
  const remove = async () => {
    await flush();
    if (await attempt(() => api.deleteNote(note.id))) toast.info(`Deleted "${note.title}".`, { label: "Undo", run: undoLast });
  };
  const exportAs = async (kind: "md" | "pdf") => {
    await flush();
    try {
      const path = await api.exportNote(note.id, kind);
      if (path) toast.info(`Saved ${path}`, { label: "Show", run: () => void api.openPath(path.replace(/[\\/][^\\/]+$/, "")).catch(() => undefined) });
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-0.5 border-b border-line bg-panel px-3">
        <FormatTools page={page} />
        <SaveStatus saving={page.saving} className="ml-auto" />
        <ModeSwitch mode={mode} setMode={setMode} />
        <IconButton label={note.pinned ? "Unpin" : "Pin to top"} onClick={togglePin}>{note.pinned ? <PinOff size={15} /> : <Pin size={15} />}</IconButton>
        <IconButton label="Export as Markdown (.md)" onClick={() => void exportAs("md")}><FileText size={15} /></IconButton>
        <IconButton label="Export as PDF" onClick={() => void exportAs("pdf")}><FileDown size={15} /></IconButton>
        <IconButton label="Delete note" className="hover:text-danger" onClick={() => void remove()}><Trash2 size={15} /></IconButton>
        <Sep />
        {!listOpen && <IconButton label="New note" onClick={onNew}><Plus size={15} /></IconButton>}
        <IconButton label={listOpen ? "Hide notes list" : "Show notes list"} onClick={toggleList}>
          {listOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}</IconButton>
      </div>
      <PagePanes page={page} mode={mode} />
    </div>
  );
}
