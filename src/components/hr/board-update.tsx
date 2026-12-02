import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  FileDown,
  History,
  Pencil,
  Plus,
  Presentation,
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
  normalizeContent,
  parseBody,
  type BoardContent,
  type BoardSection,
  type ContentDiff,
  type LineChange,
  type Revision,
  type RevisionMeta,
} from "@/lib/hr/board-update";
import {
  getBoardRevision,
  getBoardUpdate,
  saveBoardUpdateFn,
} from "@/lib/hr/board-update.functions";
import { useBoardPack } from "./export/context";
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

function Body({ body }: { body: string }) {
  const lines = parseBody(body);
  if (!lines.length) return null;
  return (
    <div className="space-y-1.5">
      {lines.map((l, i) =>
        l.kind === "gap" ? (
          <div key={i} className="h-1" />
        ) : l.kind === "bullet" ? (
          <div key={i} className="flex gap-2.5">
            <span className="mt-[5px] size-3 shrink-0 rounded-[2px] border-[1.5px] border-es-ink/70" />
            <span className="text-[14px] leading-snug text-es-ink">
              {l.text}
            </span>
          </div>
        ) : (
          <p key={i} className="text-[14px] leading-snug text-es-ink">
            {l.text}
          </p>
        ),
      )}
    </div>
  );
}

function LineDiff({ lines }: { lines: LineChange[] }) {
  return (
    <div className="space-y-1">
      {lines.map((l, i) => {
        const text = l.text.replace(/^\s*[-*•▪□]\s*/, "");
        return (
          <div
            key={i}
            className={cx(
              "flex gap-2.5 rounded-md text-[13.5px] leading-snug",
              l.kind === "added" &&
                "-mx-2 bg-[#e9f7ec] px-2 py-0.5 text-es-ink",
              l.kind === "removed" &&
                "-mx-2 bg-[#fdecec] px-2 py-0.5 text-[#b4232c] line-through",
              l.kind === "same" && "text-es-ink",
            )}
          >
            <span className="mt-[4px] size-3 shrink-0 rounded-[2px] border-[1.5px] border-current opacity-60" />
            <span className="min-w-0 flex-1">{text}</span>
            {l.kind !== "same" && (
              <span className="ml-auto shrink-0 text-[10px] font-bold uppercase no-underline">
                {l.kind === "added" ? "New" : "Removed"}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ContentView({
  content: raw,
  diff,
}: {
  content: BoardContent;
  diff?: ContentDiff;
}) {
  const content = normalizeContent(raw);
  if (diff) {
    return (
      <div className="space-y-4">
        {(content.headline || diff.headlineBefore != null) && (
          <div className="rounded-lg bg-es-blue/5 px-3 py-2">
            <div className="text-[15px] font-semibold text-es-blue">
              {content.headline || "—"}
            </div>
            {diff.headlineBefore != null && (
              <div className="text-xs text-secondary-foreground line-through">
                {diff.headlineBefore || "(no key message)"}
              </div>
            )}
          </div>
        )}
        {diff.sections.map((s) => (
          <div
            key={s.id}
            className={cx(s.status === "removed" && "opacity-80")}
          >
            <div className="mb-1 flex items-center gap-2 text-[14px] font-semibold text-es-ink">
              <span className={cx(s.status === "removed" && "line-through")}>
                {s.title || "Untitled category"}
              </span>
              {s.status !== "same" && (
                <span
                  className={cx(
                    "rounded-full px-1.5 text-[10px] font-bold uppercase",
                    s.status === "added" && "bg-[#e9f7ec] text-[#237a35]",
                    s.status === "removed" && "bg-[#fdecec] text-[#b4232c]",
                    s.status === "changed" && "bg-[#fff8e6] text-[#a86b00]",
                  )}
                >
                  {s.status === "changed" ? "Edited" : s.status}
                </span>
              )}
              {s.titleBefore !== undefined && (
                <span className="text-xs font-normal text-secondary-foreground line-through">
                  {s.titleBefore}
                </span>
              )}
            </div>
            {(s.headline || s.headlineBefore) && (
              <div className="mb-1 text-[13px] font-semibold text-es-blue">
                {s.headline}
                {s.headlineBefore !== undefined && (
                  <span className="ml-2 font-normal text-secondary-foreground line-through">
                    {s.headlineBefore}
                  </span>
                )}
              </div>
            )}
            <LineDiff lines={s.lines} />
          </div>
        ))}
      </div>
    );
  }
  if (!content.sections.length && !content.headline)
    return <p className="text-sm text-secondary-foreground">No notes yet.</p>;
  return (
    <div className="space-y-4">
      {content.headline && (
        <div className="rounded-lg border-l-4 border-es-green bg-es-blue/5 px-3 py-2 text-[15px] font-semibold leading-snug text-es-blue">
          {content.headline}
        </div>
      )}
      {content.sections.map((s) => (
        <div key={s.id}>
          <div className="text-[14px] font-semibold text-es-ink">
            {s.title || "Untitled category"}
          </div>
          {s.headline && (
            <div className="mt-0.5 text-[13px] font-semibold text-es-blue">
              {s.headline}
            </div>
          )}
          <div className="mt-1.5 pl-1">
            <Body body={s.body} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- editor

const fieldLabel =
  "text-[11px] font-semibold uppercase tracking-wider text-secondary-foreground";
const inputCls =
  "mt-1 h-9 w-full rounded-lg border border-border bg-white px-3 text-sm outline-none focus:border-es-blue focus:ring-2 focus:ring-es-blue/20";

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
  const [draft, setDraft] = useState<BoardContent>(() =>
    clone(normalizeContent(initial)),
  );
  const [period, setPeriod] = useState(initialPeriod);
  const [summary, setSummary] = useState("");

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
  const setSection = (si: number, patch: Partial<BoardSection>) =>
    update((c) => Object.assign(c.sections[si], patch));

  const changes = diffCount(diffContent(initial, draft));
  const dirty =
    changes.added + changes.removed + changes.changed > 0 ||
    period !== initialPeriod;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
        <label className="block">
          <span className={fieldLabel}>Reporting period</span>
          <input
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            placeholder="e.g. Q4 2026 Board"
            className={inputCls}
          />
        </label>
        <label className="block">
          <span className={fieldLabel}>Key message (optional)</span>
          <input
            value={draft.headline}
            onChange={(e) => update((c) => void (c.headline = e.target.value))}
            placeholder="e.g. Turnover remains under 10%; craft hiring ahead of plan"
            className={inputCls}
          />
        </label>
      </div>

      {draft.sections.map((s: BoardSection, si) => (
        <div
          key={s.id}
          className="rounded-lg border border-border bg-[#fafbfc] p-3"
        >
          <div className="flex items-center gap-1">
            <input
              value={s.title}
              onChange={(e) => setSection(si, { title: e.target.value })}
              placeholder="Category (e.g. Workforce)"
              className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-[14px] font-semibold outline-none hover:border-border focus:border-es-blue focus:bg-white"
            />
            <IconButton
              title="Move category up"
              disabled={si === 0}
              onClick={() => update((c) => move(c.sections, si, -1))}
            >
              <ArrowUp className="size-4" />
            </IconButton>
            <IconButton
              title="Move category down"
              disabled={si === draft.sections.length - 1}
              onClick={() => update((c) => move(c.sections, si, 1))}
            >
              <ArrowDown className="size-4" />
            </IconButton>
            <IconButton
              title="Delete category"
              tone="danger"
              onClick={() => update((c) => void c.sections.splice(si, 1))}
            >
              <Trash2 className="size-4" />
            </IconButton>
          </div>
          <input
            value={s.headline}
            onChange={(e) => setSection(si, { headline: e.target.value })}
            placeholder="Headline (optional)"
            className="mt-2 h-8 w-full rounded-md border border-border bg-white px-2 text-[13px] font-semibold text-es-blue outline-none placeholder:font-normal focus:border-es-blue"
          />
          <textarea
            value={s.body}
            onChange={(e) => setSection(si, { body: e.target.value })}
            placeholder={
              "Write freely. Start a line with - for a bullet.\n- Example bullet\nPlain lines become paragraphs."
            }
            rows={Math.min(14, Math.max(4, s.body.split("\n").length + 1))}
            className="mt-2 w-full rounded-md border border-border bg-white px-2.5 py-2 font-[inherit] text-[13.5px] leading-relaxed outline-none focus:border-es-blue"
          />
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
                headline: "",
                body: "",
                items: [],
              }),
          )
        }
        className="inline-flex items-center gap-1 self-start rounded-lg border border-dashed border-border px-3 py-1.5 text-xs font-medium text-es-blue hover:bg-secondary"
      >
        <Plus className="size-3.5" /> Add category
      </button>

      <div className="rounded-lg border border-border bg-white p-3">
        <label className="block">
          <span className={fieldLabel}>
            What changed?{" "}
            <span className="font-normal normal-case tracking-normal">
              (saved in the history)
            </span>
          </span>
          <input
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="e.g. VP, QA filled; added Labor Relations Manager opening"
            className={inputCls}
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-secondary-foreground">
            {dirty
              ? `${changes.added} lines added · ${changes.changed} headlines edited · ${changes.removed} lines removed`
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
  const pack = useBoardPack();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => getBoardUpdate(),
    staleTime: 30_000,
  });
  const state = q.data;
  const latest = state?.latest ?? null;
  const content = normalizeContent(latest?.content ?? DEFAULT_BOARD_CONTENT);

  const subtitle = !state
    ? "Loading…"
    : !state.available
      ? (state.error ?? "Notes storage unavailable")
      : latest
        ? `${latest.period ? `${latest.period} · ` : ""}Updated ${when(latest.createdAt)} by ${latest.authorName} · ${state.history.length} version${state.history.length === 1 ? "" : "s"}`
        : "Starting from the last board deck — edit and save to begin tracking changes";

  const actions =
    mode === "view" ? (
      <>
        {pack && (
          <>
            <Btn onClick={() => pack.run("pptx")} disabled={!!pack.busy}>
              <Presentation className="size-3.5" />
              {pack.busy === "pptx" ? "Building…" : "PPT"}
            </Btn>
            <Btn onClick={() => pack.run("pdf")} disabled={!!pack.busy}>
              <FileDown className="size-3.5" />
              {pack.busy === "pdf" ? "Building…" : "PDF"}
            </Btn>
          </>
        )}
        {state?.available && state.history.length > 0 && (
          <Btn onClick={() => setMode("history")}>
            <History className="size-3.5" /> History
          </Btn>
        )}
        {state?.available && (
          <Btn primary onClick={() => setMode("edit")}>
            <Pencil className="size-3.5" /> Edit
          </Btn>
        )}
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
