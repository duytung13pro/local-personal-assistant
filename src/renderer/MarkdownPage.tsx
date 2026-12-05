// The Markdown + LaTeX page editor shared by Notes and checklist task pages: CodeMirror on one side, a live KaTeX
// preview on the other, autosave, scroll sync, and clickable checkboxes and links in the preview.
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { Bold, Code, Columns2, Eye, Heading, Italic, Link, List, ListChecks, PenLine, Quote, Sigma, Table } from "lucide-react";
import "katex/dist/katex.min.css";
import "katex/contrib/copy-tex"; // copying rendered math copies its LaTeX source
import "./note.css";
import { renderNote, toggleStep } from "../shared/markdown";
import { api, attempt, cx, toast } from "./lib";
import { IconButton } from "./ui";
import { block, noteExtensions, prefix, topLine, wrap } from "./noteEditor";

export type Mode = "write" | "split" | "read";
export type SaveState = "saved" | "saving" | "error";
const SAVE_MS = 500;

/** Write / Split / Read, remembered under `key`. */
export function useMode(key: string, initial: Mode = "split"): [Mode, (m: Mode) => void] {
  const [mode, setMode] = useState<Mode>(() => {
    try { return (localStorage.getItem(key) as Mode) || initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, mode); } catch { /* storage off */ } }, [key, mode]);
  return [mode, setMode];
}

/**
 * One editor for one page (key the component using it by the page id). `save` is called with the text after a short
 * pause in typing, and when the page closes.
 */
export function usePage(initial: string, save: (body: string) => Promise<unknown>, focusIfEmpty = true) {
  const host = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [body, setBody] = useState(initial);
  const [saving, setSaving] = useState<SaveState>("saved");
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const centerLine = useRef<number | null>(null); // 0-based source line of the latest edit, until the preview centers on it
  const lastEdit = useRef(0);
  const saveRef = useRef(save);
  saveRef.current = save;

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const text = pending.current;
    if (text === null) return;
    pending.current = null;
    try {
      await saveRef.current(text);
      if (pending.current === null) setSaving("saved");
    } catch (e) {
      pending.current ??= text;
      setSaving("error");
      toast.error(String((e as Error).message ?? e));
    }
  }, []);

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({ doc: initial, extensions: noteExtensions((doc) => {
        const cur = view.current;
        if (cur) { centerLine.current = cur.state.doc.lineAt(cur.state.selection.main.head).number - 1; lastEdit.current = Date.now(); }
        setBody(doc);
        pending.current = doc;
        setSaving("saving");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), SAVE_MS);
      }) }),
    });
    view.current = v;
    if (!initial && focusIfEmpty) v.focus();
    const onScroll = () => syncPreview(topLine(v));
    v.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    const onUnload = () => void flush();
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      v.scrollDOM.removeEventListener("scroll", onScroll);
      void flush();
      v.destroy();
      view.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shownBody = useDeferredValue(body);
  const html = useMemo(() => renderNote(shownBody), [shownBody]);

  /** Scroll the preview so the editor's top line sits at its top (when you scroll the editor). */
  const syncPreview = (line: number) => {
    const box = preview.current;
    if (!box || box.hidden || Date.now() - lastEdit.current < 400) return; // while typing, the edit point wins
    const y = previewY(box, line);
    box.scrollTop = y === null ? 0 : y - 12;
  };

  // After an edit, center the preview on the edited spot once it shows the new text.
  useLayoutEffect(() => {
    const box = preview.current;
    if (centerLine.current === null || shownBody !== body || !box || box.hidden) return;
    const y = previewY(box, centerLine.current);
    centerLine.current = null;
    if (y !== null) box.scrollTop = y - box.clientHeight / 2;
  }, [html, shownBody, body]);

  const act = (fn: (v: EditorView) => unknown) => () => { if (view.current) fn(view.current); };

  /** Links open in the browser; checkboxes tick the matching `- [ ]` line in the text (and so save). */
  const onPreviewClick = (e: MouseEvent) => {
    const el = e.target as HTMLElement;
    const box = el.closest<HTMLInputElement>("input[data-step]");
    if (box) {
      e.preventDefault();
      const v = view.current;
      if (!v) return;
      const line = Number(box.dataset.step);
      const next = toggleStep(v.state.doc.toString(), line);
      if (next === null || line + 1 > v.state.doc.lines) return;
      const l = v.state.doc.line(line + 1);
      v.dispatch({ changes: { from: l.from, to: l.to, insert: next.split("\n")[line] }, userEvent: "input.toggle" });
      centerLine.current = null; // a tick in the preview shouldn't move the preview
      return;
    }
    const a = el.closest("a");
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href") ?? "";
    if (/^(https?:|mailto:)/i.test(href)) void attempt(() => api.openLink(href));
  };

  return { host, preview, view, body, shownBody, html, saving, flush, act, onPreviewClick };
}
export type Page = ReturnType<typeof usePage>;

/** Editor and preview side by side (or one of them), each scrolling on its own. */
export function PagePanes({ page, mode, empty = "Nothing to preview yet.", top }: {
  page: Page; mode: Mode; empty?: string; top?: ReactNode;
}) {
  return (
    <div className={cx("grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)]", mode === "split" ? "grid-cols-2" : "grid-cols-1")}>
      <div ref={page.host} hidden={mode === "read"} className={cx("note-scroll min-h-0 overflow-hidden bg-panel", mode === "split" && "border-r border-line")} />
      <div ref={page.preview} hidden={mode === "write"} onClick={page.onPreviewClick} data-selectable
        className="note-scroll relative min-h-0 overflow-y-auto bg-bg px-8 pt-6 pb-[50vh]">
        {top}
        {page.shownBody.trim() ? <article className="note-prose" dangerouslySetInnerHTML={{ __html: page.html }} />
          : <p className="note-prose text-faint">{empty}</p>}
      </div>
    </div>
  );
}

/** Formatting buttons for the toolbar. `compact` drops the less common ones for narrow toolbars. */
export function FormatTools({ page, compact = false }: { page: Page; compact?: boolean }) {
  const { act } = page;
  return (
    <>
      <Tool label="Heading (toggle)" onClick={act((v) => prefix(v, "## "))}><Heading size={15} /></Tool>
      <Tool label="Bold (Ctrl+B)" onClick={act((v) => wrap(v, "**", "**", "bold"))}><Bold size={15} /></Tool>
      <Tool label="Italic (Ctrl+I)" onClick={act((v) => wrap(v, "*", "*", "italic"))}><Italic size={15} /></Tool>
      {!compact && <Tool label="Link (Ctrl+K)" onClick={act((v) => wrap(v, "[", "](https://)", "link"))}><Link size={15} /></Tool>}
      <Sep />
      <Tool label="Inline math (Ctrl+M)" onClick={act((v) => wrap(v, "$", "$", "x"))}><span className="font-serif text-[15px] italic">x</span></Tool>
      <Tool label="Display math (Ctrl+Shift+M)" onClick={act((v) => block(v, "$$\n", "\n$$", "x"))}><Sigma size={15} /></Tool>
      {!compact && <Tool label="Numbered equations (align)" onClick={act((v) => block(v, "\\begin{align}\n", " \\\\\n\\end{align}", "a &= b"))}>
        <span className="text-[11.5px] font-semibold">(1)</span></Tool>}
      <Sep />
      <Tool label="Bulleted list" onClick={act((v) => prefix(v, "- "))}><List size={15} /></Tool>
      <Tool label="Checklist" onClick={act((v) => prefix(v, "- [ ] "))}><ListChecks size={15} /></Tool>
      {!compact && <Tool label="Quote" onClick={act((v) => prefix(v, "> "))}><Quote size={15} /></Tool>}
      <Tool label="Code block" onClick={act((v) => block(v, "```\n", "\n```", "code"))}><Code size={15} /></Tool>
      {!compact && <Tool label="Table" onClick={act((v) => block(v, "| ", " | B |\n|---|---|\n| 1 | 2 |", "A"))}><Table size={15} /></Tool>}
    </>
  );
}

export function SaveStatus({ saving, className }: { saving: SaveState; className?: string }) {
  return (
    <span className={cx("pr-2 text-[12px]", saving === "error" ? "text-danger" : "text-faint", className)} aria-live="polite">
      {saving === "saving" ? "Saving…" : saving === "error" ? "Not saved" : "Saved"}</span>
  );
}

export function ModeSwitch({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  return (
    <div role="radiogroup" aria-label="Layout" className="mr-1 inline-flex h-8 shrink-0 items-center rounded-lg border border-line-strong bg-[#f1f1ee] p-0.5">
      {([["write", "Write", <PenLine key="w" size={14} />], ["split", "Split", <Columns2 key="s" size={14} />], ["read", "Read", <Eye key="r" size={14} />]] as const)
        .map(([m, label, icon]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} title={label} aria-label={label} onClick={() => setMode(m)}
            className={cx("inline-grid h-full w-8 place-items-center rounded-md transition-[background-color,color] duration-100",
              mode === m ? "bg-panel text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-muted hover:text-ink")}>{icon}</button>
        ))}
    </div>
  );
}

/**
 * Where 0-based source line `line` appears in the preview, in px from the top of its scroll content:
 * the top of the block holding that line, plus how far into the block the line is.
 */
function previewY(box: HTMLElement, line: number): number | null {
  let best: HTMLElement | null = null;
  for (const el of box.querySelectorAll<HTMLElement>("[data-line]")) { if (Number(el.dataset.line) <= line) best = el; else break; }
  if (!best) return null;
  const top = best.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  const start = Number(best.dataset.line);
  const end = Number(best.dataset.end ?? start + 1);
  const frac = Math.min(1, Math.max(0, (line - start) / Math.max(1, end - start)));
  return top + frac * best.offsetHeight;
}

export function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <IconButton label={label} className="size-8" onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</IconButton>;
}
export const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />;
