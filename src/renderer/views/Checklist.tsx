import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, FileText, Plus, Search, Trash2, X } from "lucide-react";
import type { Priority, Task } from "../../shared/types";
import { fmtShort } from "../../shared/dates";
import { matches, type Due, type Status } from "../../shared/filters";
import { taskSteps, type Steps } from "../../shared/markdown";
import { api, attempt, cx, toast, undoLast, useData } from "../lib";
import { Button, Checkbox, IconButton, inputCls, selectCls } from "../ui";
import { FormatTools, ModeSwitch, PagePanes, SaveStatus, Sep, useMode, usePage } from "../MarkdownPage";
import type { Ctx } from "../App";

/** Below this width an open task page takes the whole view; above it, the list stays beside the page. */
const SIDE_BY_SIDE = 960;

/** First lines of a page, without Markdown marks, for the row under the title. */
const snippet = (notes: string) => notes.split(/\r?\n/).map((l) => l.trim().replace(/^(#{1,6}|>|[-+*])\s+/, "")).filter(Boolean)
  .slice(0, 2).join(" ").replace(/\*\*|__|`|~~/g, "").slice(0, 120);

export function Checklist({ ctx }: { ctx: Ctx }) {
  const [tasks] = useData(() => api.listTasks(), [], ["tasks"]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("open");
  const [priority, setPriority] = useState("all");
  const [due, setDue] = useState<Due>("any");
  const [openId, setOpenId] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ctx.searchSignal) { search.current?.focus(); search.current?.select(); } }, [ctx.searchSignal]);

  // Side by side when there's room for both.
  const root = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const el = root.current!;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setWide(el.clientWidth >= SIDE_BY_SIDE); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = tasks ?? [];
  const open = all.find((t) => t.id === openId) ?? null;
  useEffect(() => { if (tasks && openId && !open) setOpenId(null); }, [tasks, openId, open]); // deleted elsewhere
  const shown = useMemo(() => all.filter((t) => matches(t, query, status, priority, due, ctx.today)),
    [all, query, status, priority, due, ctx.today]);
  const steps = useMemo(() => new Map(all.map((t) => [t.id, t.notes.includes("[") ? taskSteps(t.notes) : NO_STEPS])), [all]);
  const filtered = query || status !== "open" || priority !== "all" || due !== "any";
  const sideBySide = !!open && wide;

  const toggle = async (t: Task, done: boolean) => {
    if (await attempt(() => api.setTaskDone(t.id, done)))
      toast.info(done ? `Completed "${t.title}".` : `Reopened "${t.title}".`, { label: "Undo", run: undoLast });
  };

  return (
    <div ref={root} className={cx("grid h-full grid-rows-[minmax(0,1fr)]", sideBySide ? "grid-cols-[minmax(340px,400px)_1fr]" : "grid-cols-[1fr]")}>
      <section hidden={!!open && !wide} className={cx("flex min-h-0 flex-col pt-4 pb-4", sideBySide ? "border-r border-line px-4" : "px-6")}>
        <header className="flex items-center pb-4">
          <h1 className="text-[22px] font-semibold">Checklist</h1>
          <Button variant="primary" className="ml-auto" icon={<Plus size={15} />} onClick={() => ctx.editTask({})}>New task</Button>
        </header>
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <div className={cx("relative flex-1", sideBySide ? "min-w-full" : "min-w-[260px]")}>
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
            <input ref={search} className={cx(inputCls, "pl-9")} placeholder="Search titles and pages  (Ctrl+F)" value={query}
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }} />
          </div>
          <Segmented value={status} onChange={setStatus} options={[["open", "Open"], ["done", "Done"], ["all", "All"]]} />
          <select aria-label="Priority" className={selectCls} value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="all">Any priority</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
          </select>
          <select aria-label="Due" className={selectCls} value={due} onChange={(e) => setDue(e.target.value as Due)}>
            <option value="any">Any date</option><option value="overdue">Overdue</option><option value="today">Today</option>
            <option value="upcoming">Upcoming</option><option value="none">No due date</option>
          </select>
          {filtered && <Button variant="ghost" size="sm" onClick={() => { setQuery(""); setStatus("open"); setPriority("all"); setDue("any"); }}>Reset</Button>}
        </div>
        <p className="pb-2 text-[12.5px] text-muted">Showing {shown.length} of {all.length} tasks</p>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line bg-panel" role="listbox" aria-label="Tasks">
          {shown.length === 0 && <p className="p-6 text-center text-[13.5px] text-faint">{all.length ? "No tasks match these filters." : "No tasks yet. Press Ctrl+N to add one."}</p>}
          {shown.map((t) => (
            <TaskRow key={t.id} t={t} steps={steps.get(t.id) ?? NO_STEPS} today={ctx.today} selected={t.id === openId} compact={sideBySide}
              onOpen={() => setOpenId(t.id)} onToggle={(v) => void toggle(t, v)} />
          ))}
        </div>
        <p className="pt-2 text-[12px] text-faint">
          {sideBySide ? "Click a task to open its page" : "Click a task to open its page · Space toggles done · Ctrl+Z undoes"}</p>
      </section>

      {open && <TaskPage key={open.id} task={open} steps={steps.get(open.id) ?? NO_STEPS} sideBySide={sideBySide}
        onClose={() => setOpenId(null)} onToggle={(v) => void toggle(open, v)} />}
    </div>
  );
}

const NO_STEPS: Steps = { done: 0, total: 0, next: "" };

function TaskRow({ t, steps, today, selected, compact, onOpen, onToggle }: {
  t: Task; steps: Steps; today: string; selected: boolean; compact: boolean; onOpen: () => void; onToggle: (v: boolean) => void;
}) {
  const overdue = !t.done && !!t.due && t.due < today;
  const hasPage = !!t.notes.trim();
  const sub = steps.total ? steps.next : snippet(t.notes);
  return (
    <div role="option" aria-selected={selected} tabIndex={0} onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter") onOpen(); if (e.key === " ") { e.preventDefault(); onToggle(!t.done); } }}
      className={cx("flex cursor-pointer items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0 transition-colors duration-100",
        selected ? "bg-accent-soft/60" : "hover:bg-[#fafaf8]")}>
      <Checkbox checked={t.done} onChange={onToggle} label={`Complete ${t.title}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cx("truncate text-[14px]", t.done && "text-faint line-through", selected && "font-semibold")}>{t.title}</span>
          {hasPage && <FileText size={12.5} className="shrink-0 text-faint" aria-label="Has a page" />}
        </span>
        {sub && <span className="block truncate text-[12px] text-muted">{steps.total ? <>Next: {sub}</> : sub}</span>}
      </span>
      {steps.total > 0 && <StepBadge steps={steps} />}
      {t.priority !== "normal" && <span className={cx("rounded-full px-2 text-[11.5px] font-medium leading-5",
        t.priority === "high" ? "bg-accent-soft text-accent-ink" : "bg-[#efefec] text-muted")}>{t.priority}</span>}
      <span className={cx("text-right text-[12.5px]", compact ? "w-[52px]" : "w-[88px]", overdue ? "font-medium text-warn" : "text-muted")}>
        {t.due ? fmtShort(t.due) : "—"}</span>
    </div>
  );
}

function StepBadge({ steps }: { steps: Steps }) {
  const all = steps.done === steps.total;
  return (
    <span title={`${steps.done} of ${steps.total} steps done`}
      className={cx("shrink-0 rounded-full px-2 text-[11.5px] font-medium tabular-nums leading-5",
        all ? "bg-[#e6f4ea] text-[#1e6b3a]" : "bg-[#efefec] text-muted")}>{steps.done}/{steps.total}</span>
  );
}

/** A task opened as a page: title, done, due date and priority on top, then the Markdown + LaTeX page. */
function TaskPage({ task, steps, sideBySide, onClose, onToggle }: {
  task: Task; steps: Steps; sideBySide: boolean; onClose: () => void; onToggle: (v: boolean) => void;
}) {
  const [mode, setMode] = useMode("tasks:mode");
  const page = usePage(task.notes, (notes) => api.updateTask(task.id, { notes }), false);
  const [title, setTitle] = useState(task.title);
  useEffect(() => setTitle(task.title), [task.title]);

  const saveTitle = () => {
    const t = title.trim();
    if (!t) { setTitle(task.title); return; }
    if (t !== task.title) void attempt(() => api.updateTask(task.id, { title: t }));
  };
  const onTitleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); page.view.current?.focus(); }
    if (e.key === "Escape") { setTitle(task.title); (e.target as HTMLInputElement).blur(); }
  };
  const close = async () => { await page.flush(); onClose(); };
  const remove = async () => {
    await page.flush();
    if (await attempt(() => api.deleteTask(task.id))) toast.info(`Deleted "${task.title}".`, { label: "Undo", run: undoLast });
  };
  // Esc closes the page, unless it's for the editor (closing completions, find) or a field
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const el = document.activeElement;
      if (el?.closest(".cm-editor") || el?.matches("input, select, textarea") || document.querySelector("[role=dialog]")) return;
      void close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const allDone = steps.total > 0 && steps.done === steps.total;

  return (
    <div className="flex min-h-0 min-w-0 flex-col bg-panel">
      <div className="flex h-12 shrink-0 items-center gap-0.5 border-b border-line px-3">
        {sideBySide
          ? <IconButton label="Close page (Esc)" onClick={() => void close()}><X size={16} /></IconButton>
          : <Button variant="ghost" size="sm" icon={<ArrowLeft size={15} />} onClick={() => void close()}>Checklist</Button>}
        <Sep />
        <FormatTools page={page} compact />
        <SaveStatus saving={page.saving} className="ml-auto" />
        <ModeSwitch mode={mode} setMode={setMode} />
        <IconButton label="Delete task" className="hover:text-danger" onClick={() => void remove()}><Trash2 size={15} /></IconButton>
      </div>

      <div className="shrink-0 border-b border-line px-6 pt-4 pb-3">
        <div className="flex items-center gap-3">
          <Checkbox checked={task.done} onChange={onToggle} label={`Complete ${task.title}`} />
          <input aria-label="Task title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle} onKeyDown={onTitleKey}
            className={cx("min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-[22px] font-semibold outline-none hover:bg-hover focus:bg-hover",
              task.done && "text-faint line-through")} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-[30px] text-[13px]">
          <input type="date" aria-label="Due date" value={task.due} className={cx(selectCls, "h-8 w-auto text-[13px]")}
            onChange={(e) => void attempt(() => api.updateTask(task.id, { due: e.target.value }))} />
          {task.due && <Button variant="ghost" size="sm" onClick={() => void attempt(() => api.updateTask(task.id, { due: "" }))}>No date</Button>}
          <select aria-label="Priority" value={task.priority} className={cx(selectCls, "h-8 w-auto text-[13px]")}
            onChange={(e) => void attempt(() => api.updateTask(task.id, { priority: e.target.value as Priority }))}>
            <option value="high">High priority</option><option value="normal">Normal priority</option><option value="low">Low priority</option>
          </select>
          {steps.total > 0 && (
            <span className="ml-1 flex items-center gap-2 text-muted">
              <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[#e8e8e3]" aria-hidden>
                <span className={cx("block h-full rounded-full", allDone ? "bg-[#2f9e5a]" : "bg-accent")}
                  style={{ width: `${(steps.done / steps.total) * 100}%` }} />
              </span>
              {steps.done} of {steps.total} steps
            </span>
          )}
          {allDone && !task.done && <Button size="sm" variant="primary" onClick={() => onToggle(true)}>All steps done · Mark complete</Button>}
        </div>
      </div>

      <PagePanes page={page} mode={mode} empty="Write anything about this task. Add steps with - [ ] (the Checklist button above)." />
    </div>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div role="radiogroup" className="inline-flex h-9 items-center rounded-lg border border-line-strong bg-[#f1f1ee] p-0.5">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cx("h-full rounded-md px-3 text-[13px] transition-[background-color,color,box-shadow] duration-100",
            value === v ? "bg-panel font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-muted hover:text-ink")}>{label}</button>
      ))}
    </div>
  );
}
