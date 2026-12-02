import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  History,
  MessageSquarePlus,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import {
  DEFAULT_BOARD_CONTENT,
  diffContent,
  diffCount,
  type BoardContent,
  type BoardItem,
  type BoardSection,
  type ContentDiff,
  type Revision,
  type RevisionMeta,
} from "@/lib/hr/board-update";
import {
  getBoardRevision,
  getBoardUpdate,
  saveBoardUpdateFn,
} from "@/lib/hr/board-update.functions";
import { formatDate } from "@/lib/hr/shared";

import { Panel, cx } from "./ui";

const KEY = ["board-update"] as const;
const newId = () => crypto.randomUUID().slice(0, 12);
const clone = (c: BoardContent): BoardContent => JSON.parse(JSON.stringify(c));

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

function IconButton({
  onClick,
  title,
  children,
  disabled,
  tone = "default",
}: {
  onClick: () => void;
  title: string;
  children: ReactNode;
  disabled?: boolean;
  tone?: "default" | "danger";
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-secondary-foreground hover:bg-secondary disabled:opacity-30",
        tone === "danger" && "hover:bg-[#fdecec] hover:text-[#b4232c]",
      )}
    >
      {children}
    </button>
  );
}

function Btn({
  onClick,
  children,
  primary,
  disabled,
}: {
  onClick: () => void;
  children: ReactNode;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-50",
        primary
          ? "bg-es-blue text-white hover:bg-es-blue-dark"
          : "border border-border bg-white text-es-ink hover:bg-secondary",
      )}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- read-only rendering

type Mark = "added" | "changed" | null;

function ItemView({
  item,
  mark,
  before,
}: {
  item: BoardItem;
  mark?: Mark;
  before?: BoardItem;
}) {
  return (
    <li
      className={cx(
        "flex gap-2.5 rounded-md",
        mark === "added" && "-mx-2 bg-[#e9f7ec] px-2 py-1",
        mark === "changed" && "-mx-2 bg-[#fff8e6] px-2 py-1",
      )}
    >
      <span className="mt-[5px] size-3 shrink-0 rounded-[2px] border-[1.5px] border-es-ink/70" />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] leading-snug text-es-ink">
          {item.text}
          {item.date && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 align-middle text-[11px] font-medium text-secondary-foreground">
              <CalendarDays className="size-3" />
              {formatDate(item.date)}
            </span>
          )}
          {mark === "added" && (
            <span className="ml-2 text-[10px] font-bold uppercase text-[#237a35]">
              New
            </span>
          )}
          {mark === "changed" && (
            <span className="ml-2 text-[10px] font-bold uppercase text-[#a86b00]">
              Edited
            </span>
          )}
        </div>
        {item.note && (
          <div className="mt-0.5 text-[12.5px] leading-snug text-secondary-foreground">
            {item.note}
          </div>
        )}
        {mark === "changed" && before && (
          <div className="mt-0.5 text-[12px] text-secondary-foreground line-through decoration-[#b4232c]/60">
            {before.text}
            {before.date ? ` · ${formatDate(before.date)}` : ""}
            {before.note ? ` — ${before.note}` : ""}
          </div>
        )}
      </div>
    </li>
  );
}

function ContentView({
  content,
  diff,
}: {
  content: BoardContent;
  diff?: ContentDiff;
}) {
  const marks = new Map<string, { mark: Mark; before?: BoardItem }>();
  const removedBySection = new Map<string, BoardItem[]>();
  for (const c of diff?.items ?? []) {
    if (c.kind === "added") marks.set(c.item.id, { mark: "added" });
    else if (c.kind === "changed")
      marks.set(c.item.id, { mark: "changed", before: c.before });
    else
      removedBySection.set(c.section, [
        ...(removedBySection.get(c.section) ?? []),
        c.item,
      ]);
  }
  const removedSections = new Set(diff?.sectionsRemoved ?? []);
  if (!content.sections.length && !removedSections.size)
    return <p className="text-sm text-secondary-foreground">No notes yet.</p>;
  return (
    <div className="space-y-4">
      {content.sections.map((s) => (
        <div key={s.id}>
          <div className="mb-1.5 text-[14px] font-semibold text-es-ink">
            {s.title || "Untitled section"}
          </div>
          <ul className="space-y-1.5 pl-1">
            {s.items.map((i) => (
              <ItemView
                key={i.id}
                item={i}
                mark={marks.get(i.id)?.mark}
                before={marks.get(i.id)?.before}
              />
            ))}
            {(removedBySection.get(s.title) ?? []).map((i) => (
              <li
                key={`rm-${i.id}`}
                className="-mx-2 flex gap-2.5 rounded-md bg-[#fdecec] px-2 py-1"
              >
                <span className="mt-[5px] size-3 shrink-0 rounded-[2px] border-[1.5px] border-[#b4232c]/60" />
                <span className="text-[13px] text-[#b4232c] line-through">
                  {i.text}
                </span>
                <span className="ml-auto text-[10px] font-bold uppercase text-[#b4232c]">
                  Removed
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {[...removedSections].map((title) => (
        <div
          key={`rms-${title}`}
          className="rounded-md bg-[#fdecec] px-2 py-1.5 text-[13px] text-[#b4232c]"
        >
          Section removed: <span className="line-through">{title}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- editor

function Editor({
  initial,
  initialPeriod,
  baseId,
  onDone,
}: {
  initial: BoardContent;
  initialPeriod: string;
  baseId: number | null;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<BoardContent>(() => clone(initial));
  const [period, setPeriod] = useState(initialPeriod);
  const [summary, setSummary] = useState("");
  const [openNotes, setOpenNotes] = useState<Set<string>>(
    () =>
      new Set(
        initial.sections.flatMap((s) =>
          s.items.filter((i) => i.note).map((i) => i.id),
        ),
      ),
  );

  const save = useMutation({
    mutationFn: () =>
      saveBoardUpdateFn({ data: { baseId, period, summary, content: draft } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: KEY });
      onDone();
    },
  });

  const update = (fn: (c: BoardContent) => void) =>
    setDraft((prev) => {
      const next = clone(prev);
      fn(next);
      return next;
    });
  const move = <T,>(arr: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  };
  const setItem = (si: number, ii: number, patch: Partial<BoardItem>) =>
    update((c) => Object.assign(c.sections[si].items[ii], patch));

  const changes = diffCount(diffContent(initial, draft));
  const dirty =
    changes.added + changes.removed + changes.changed > 0 ||
    period !== initialPeriod;

  return (
    <div className="flex flex-col gap-4">
      <label className="block">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground">
          Reporting period
        </span>
        <input
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          placeholder="e.g. Q4 2026 Board"
          className="mt-1 h-9 w-full rounded-lg border border-border bg-white px-3 text-sm outline-none focus:border-es-blue focus:ring-2 focus:ring-es-blue/20"
        />
      </label>

      {draft.sections.map((s: BoardSection, si) => (
        <div
          key={s.id}
          className="rounded-lg border border-border bg-[#fafbfc] p-3"
        >
          <div className="flex items-center gap-1">
            <input
              value={s.title}
              onChange={(e) =>
                update((c) => void (c.sections[si].title = e.target.value))
              }
              placeholder="Section title"
              className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-[14px] font-semibold outline-none hover:border-border focus:border-es-blue focus:bg-white"
            />
            <IconButton
              title="Move section up"
              disabled={si === 0}
              onClick={() => update((c) => move(c.sections, si, -1))}
            >
              <ArrowUp className="size-4" />
            </IconButton>
            <IconButton
              title="Move section down"
              disabled={si === draft.sections.length - 1}
              onClick={() => update((c) => move(c.sections, si, 1))}
            >
              <ArrowDown className="size-4" />
            </IconButton>
            <IconButton
              title="Delete section"
              tone="danger"
              onClick={() => update((c) => void c.sections.splice(si, 1))}
            >
              <Trash2 className="size-4" />
            </IconButton>
          </div>
          <ul className="mt-2 space-y-2">
            {s.items.map((it, ii) => (
              <li
                key={it.id}
                className="rounded-md bg-white p-2 shadow-[0_0_0_1px_var(--border)]"
              >
                <div className="flex flex-wrap items-center gap-1">
                  <input
                    value={it.text}
                    onChange={(e) => setItem(si, ii, { text: e.target.value })}
                    placeholder="Item text"
                    className="h-8 min-w-48 flex-1 rounded-md border border-border px-2 text-[13px] outline-none focus:border-es-blue"
                  />
                  <input
                    type="date"
                    value={it.date}
                    onChange={(e) => setItem(si, ii, { date: e.target.value })}
                    title="Optional date (e.g. date filled or opened)"
                    className="h-8 w-[138px] rounded-md border border-border px-2 text-[12px] text-secondary-foreground outline-none focus:border-es-blue"
                  />
                  <IconButton
                    title={openNotes.has(it.id) ? "Hide note" : "Add a note"}
                    onClick={() =>
                      setOpenNotes((prev) => {
                        const next = new Set(prev);
                        if (next.has(it.id)) next.delete(it.id);
                        else next.add(it.id);
                        return next;
                      })
                    }
                  >
                    <MessageSquarePlus
                      className={cx(
                        "size-4",
                        (openNotes.has(it.id) || it.note) && "text-es-blue",
                      )}
                    />
                  </IconButton>
                  <IconButton
                    title="Move up"
                    disabled={ii === 0}
                    onClick={() =>
                      update((c) => move(c.sections[si].items, ii, -1))
                    }
                  >
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton
                    title="Move down"
                    disabled={ii === s.items.length - 1}
                    onClick={() =>
                      update((c) => move(c.sections[si].items, ii, 1))
                    }
                  >
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <IconButton
                    title="Delete item"
                    tone="danger"
                    onClick={() =>
                      update((c) => void c.sections[si].items.splice(ii, 1))
                    }
                  >
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
                {openNotes.has(it.id) && (
                  <textarea
                    value={it.note}
                    onChange={(e) => setItem(si, ii, { note: e.target.value })}
                    placeholder="Note (context, status, owner…)"
                    rows={2}
                    className="mt-2 w-full rounded-md border border-border px-2 py-1.5 text-[12.5px] outline-none focus:border-es-blue"
                  />
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() =>
              update(
                (c) =>
                  void c.sections[si].items.push({
                    id: newId(),
                    text: "",
                    date: "",
                    note: "",
                  }),
              )
            }
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-es-blue hover:underline"
          >
            <Plus className="size-3.5" /> Add item
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          update(
            (c) =>
              void c.sections.push({
                id: newId(),
                title: "",
                items: [{ id: newId(), text: "", date: "", note: "" }],
              }),
          )
        }
        className="inline-flex items-center gap-1 self-start rounded-lg border border-dashed border-border px-3 py-1.5 text-xs font-medium text-es-blue hover:bg-secondary"
      >
        <Plus className="size-3.5" /> Add section
      </button>

      <div className="rounded-lg border border-border bg-white p-3">
        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground">
            What changed?{" "}
            <span className="font-normal normal-case tracking-normal">
              (saved in the history)
            </span>
          </span>
          <input
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="e.g. VP, QA filled; added Labor Relations Manager opening"
            className="mt-1 h-9 w-full rounded-lg border border-border px-3 text-sm outline-none focus:border-es-blue focus:ring-2 focus:ring-es-blue/20"
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-secondary-foreground">
            {dirty
              ? `${changes.added} added · ${changes.changed} edited · ${changes.removed} removed`
              : "No changes yet"}
          </span>
          <div className="ml-auto flex gap-2">
            <Btn onClick={onDone}>
              <X className="size-3.5" /> Cancel
            </Btn>
            <Btn
              primary
              disabled={!dirty || save.isPending}
              onClick={() => save.mutate()}
            >
              <Save className="size-3.5" />{" "}
              {save.isPending ? "Saving…" : "Save version"}
            </Btn>
          </div>
        </div>
        {save.isError && (
          <p className="mt-2 rounded-md bg-[#fdecec] px-2 py-1.5 text-xs text-[#b4232c]">
            {(save.error as Error)?.message || "Couldn't save."}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- history

function HistoryView({
  history,
  latestId,
  onClose,
}: {
  history: RevisionMeta[];
  latestId: number | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<number | null>(
    history[0]?.id ?? null,
  );
  const idx = history.findIndex((h) => h.id === selected);
  const prevId = idx >= 0 ? (history[idx + 1]?.id ?? null) : null;

  const rev = useQuery({
    queryKey: [...KEY, "rev", selected],
    queryFn: () => getBoardRevision({ data: { id: selected! } }),
    enabled: selected != null,
    staleTime: Infinity,
  });
  const prev = useQuery({
    queryKey: [...KEY, "rev", prevId],
    queryFn: () => getBoardRevision({ data: { id: prevId! } }),
    enabled: prevId != null,
    staleTime: Infinity,
  });
  const restore = useMutation({
    mutationFn: (r: Revision) =>
      saveBoardUpdateFn({
        data: {
          baseId: latestId,
          period: r.period,
          summary: `Restored the version from ${when(r.createdAt)}`,
          content: r.content,
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: KEY });
      onClose();
    },
  });

  // Group the timeline by calendar day.
  const groups: { day: string; items: RevisionMeta[] }[] = [];
  for (const h of history) {
    const d = day(h.createdAt);
    const g = groups[groups.length - 1];
    if (g?.day === d) g.items.push(h);
    else groups.push({ day: d, items: [h] });
  }

  const diff = rev.data
    ? diffContent(
        prevId == null ? null : (prev.data?.content ?? null),
        rev.data.content,
      )
    : null;
  const counts = diff ? diffCount(diff) : null;

  return (
    <div className="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
      <ol className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
        {groups.map((g) => (
          <li key={g.day}>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground">
              {g.day}
            </div>
            <ul className="space-y-1 border-l-2 border-es-green/60 pl-3">
              {g.items.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(h.id)}
                    className={cx(
                      "w-full rounded-md px-2 py-1.5 text-left text-xs",
                      selected === h.id
                        ? "bg-es-blue/10 ring-1 ring-es-blue/30"
                        : "hover:bg-secondary",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 font-medium text-es-ink">
                      <span>
                        {new Date(h.createdAt).toLocaleTimeString("en-US", {
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                      {h.id === latestId && (
                        <span className="rounded-full bg-es-green px-1.5 text-[10px] font-semibold text-white">
                          Current
                        </span>
                      )}
                    </div>
                    <div className="text-secondary-foreground">
                      {h.authorName}
                    </div>
                    {h.summary && (
                      <div className="mt-0.5 line-clamp-2 text-es-ink/80">
                        {h.summary}
                      </div>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <div className="min-w-0">
        {!rev.data ? (
          <p className="text-sm text-secondary-foreground">
            {rev.isLoading ? "Loading version…" : "Select a version."}
          </p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-separator pb-3">
              <div>
                <div className="text-sm font-semibold text-es-ink">
                  {when(rev.data.createdAt)} · {rev.data.authorName}
                </div>
                <div className="text-xs text-secondary-foreground">
                  {rev.data.period ? `${rev.data.period} · ` : ""}
                  {prevId == null
                    ? "First saved version"
                    : counts
                      ? `${counts.added} added · ${counts.changed} edited · ${counts.removed} removed vs. previous`
                      : ""}
                </div>
                {rev.data.summary && (
                  <div className="mt-1 text-xs italic text-es-ink/80">
                    “{rev.data.summary}”
                  </div>
                )}
              </div>
              {rev.data.id !== latestId && (
                <Btn
                  onClick={() => restore.mutate(rev.data!)}
                  disabled={restore.isPending}
                >
                  <RotateCcw className="size-3.5" />{" "}
                  {restore.isPending ? "Restoring…" : "Restore this version"}
                </Btn>
              )}
            </div>
            {restore.isError && (
              <p className="mb-2 rounded-md bg-[#fdecec] px-2 py-1.5 text-xs text-[#b4232c]">
                {(restore.error as Error)?.message}
              </p>
            )}
            <ContentView
              content={rev.data.content}
              diff={prevId == null ? undefined : (diff ?? undefined)}
            />
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- panel

export function BoardUpdatePanel({ className }: { className?: string }) {
  const [mode, setMode] = useState<"view" | "edit" | "history">("view");
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => getBoardUpdate(),
    staleTime: 30_000,
  });
  const state = q.data;
  const latest = state?.latest ?? null;
  const content = latest?.content ?? DEFAULT_BOARD_CONTENT;

  const subtitle = !state
    ? "Loading…"
    : !state.available
      ? (state.error ?? "Notes storage unavailable")
      : latest
        ? `${latest.period ? `${latest.period} · ` : ""}Updated ${when(latest.createdAt)} by ${latest.authorName} · ${state.history.length} version${state.history.length === 1 ? "" : "s"}`
        : "Starting from the last board deck — edit and save to begin tracking changes";

  const actions =
    state?.available && mode === "view" ? (
      <>
        {state.history.length > 0 && (
          <Btn onClick={() => setMode("history")}>
            <History className="size-3.5" /> History
          </Btn>
        )}
        <Btn primary onClick={() => setMode("edit")}>
          <Pencil className="size-3.5" /> Edit
        </Btn>
      </>
    ) : mode === "history" ? (
      <Btn onClick={() => setMode("view")}>
        <X className="size-3.5" /> Close history
      </Btn>
    ) : null;

  return (
    <Panel
      title={
        mode === "edit"
          ? "Edit board update"
          : mode === "history"
            ? "Board update — change history"
            : "Board update"
      }
      subtitle={subtitle}
      actions={actions}
      className={className}
    >
      {mode === "edit" && state?.available ? (
        <Editor
          initial={content}
          initialPeriod={latest?.period ?? ""}
          baseId={latest?.id ?? null}
          onDone={() => setMode("view")}
        />
      ) : mode === "history" && state ? (
        <HistoryView
          history={state.history}
          latestId={latest?.id ?? null}
          onClose={() => setMode("view")}
        />
      ) : (
        <ContentView content={content} />
      )}
    </Panel>
  );
}
