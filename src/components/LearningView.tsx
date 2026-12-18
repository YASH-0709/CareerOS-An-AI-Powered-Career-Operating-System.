import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  GraduationCap,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { safeExternalUrl } from "../api";
import type { LearningItem, ModalState } from "../types";

interface LearningViewProps {
  items: LearningItem[];
  onOpenModal: (modal: ModalState) => void;
  onUpdateProgress: (item: LearningItem, progress: number) => void;
  onDeleteItem: (id: number) => void;
}

export function LearningView({
  items,
  onOpenModal,
  onUpdateProgress,
  onDeleteItem,
}: LearningViewProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "completed">("all");

  const avgProgress = items.length
    ? Math.round(items.reduce((acc, i) => acc + i.progress, 0) / items.length)
    : 0;

  const completedCount = items.filter((i) => i.progress >= 100).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchFilter =
        filter === "all"
          ? true
          : filter === "completed"
          ? item.progress >= 100
          : item.progress < 100;
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.provider.toLowerCase().includes(q);
      return matchFilter && matchQuery;
    });
  }, [items, query, filter]);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-outline bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">
            Skills create possibilities
          </h2>
          <p className="text-sm text-ink-secondary mt-1 tabular-nums">
            {items.length} learning {items.length === 1 ? "path" : "paths"} ·{" "}
            {completedCount} completed · {avgProgress}% average progress
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenModal({ resource: "learning", title: "Add learning path" })
          }
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus size={16} />
          Add learning path
        </button>
      </div>

      {items.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter courses or providers..."
              className="w-full pl-9 pr-8 py-2 text-sm rounded-md bg-surface border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-surface-muted border border-outline rounded-lg overflow-x-auto">
            {(
              [
                { id: "all", label: `All (${items.length})` },
                { id: "active", label: `In Progress (${items.length - completedCount})` },
                { id: "completed", label: `Completed (${completedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  filter === tab.id
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-outline bg-surface p-12 text-center">
          <GraduationCap size={26} className="mx-auto text-ink-muted mb-2" />
          <p className="text-sm font-semibold text-ink">
            {items.length === 0
              ? "Your learning tracker is empty"
              : "No courses match your current filter"}
          </p>
          <p className="text-xs text-ink-secondary mt-1 mb-4">
            {items.length === 0
              ? "Add a course, textbook, or certification you are studying right now."
              : "Try clearing your search or switching progress tabs."}
          </p>
          {items.length === 0 && (
            <button
              type="button"
              onClick={() =>
                onOpenModal({ resource: "learning", title: "Add learning path" })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
            >
              <Plus size={14} /> Add first course
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const validUrl = safeExternalUrl(item.url);
            const isComplete = item.progress >= 100;
            return (
              <div
                key={item.id}
                className="rounded-lg border border-outline bg-surface p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <BookOpen size={18} className="text-electric-text shrink-0 mt-0.5" />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Edit learning item"
                        onClick={() =>
                          onOpenModal({
                            resource: "learning",
                            title: "Edit learning path",
                            editId: item.id,
                            defaults: {
                              title: item.title,
                              provider: item.provider,
                              progress: item.progress,
                              url: item.url,
                            },
                          })
                        }
                        className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        title="Delete learning item"
                        onClick={() => onDeleteItem(item.id)}
                        className="p-1.5 rounded-md text-ink-muted hover:text-status-danger hover:bg-status-danger-bg/40 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-display text-base font-semibold text-ink leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-ink-muted mt-1">
                      {item.provider || "Independent study"}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-secondary">
                        {isComplete ? "Completed" : "Progress"}
                      </span>
                      <span className="font-mono font-semibold text-electric-text tabular-nums">
                        {item.progress}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={item.progress}
                      aria-label={`Progress for ${item.title}`}
                      onChange={(e) =>
                        onUpdateProgress(item, Number(e.target.value))
                      }
                      className="w-full accent-ocean cursor-pointer"
                    />
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={item.progress <= 0}
                          aria-label={`Decrease progress for ${item.title}`}
                          onClick={() =>
                            onUpdateProgress(item, Math.max(0, item.progress - 10))
                          }
                          className="p-1 rounded border border-outline bg-surface-low text-ink-secondary hover:text-ink disabled:opacity-40 cursor-pointer"
                        >
                          <Minus size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={item.progress >= 100}
                          aria-label={`Increase progress for ${item.title}`}
                          onClick={() =>
                            onUpdateProgress(item, Math.min(100, item.progress + 10))
                          }
                          className="p-1 rounded border border-outline bg-surface-low text-ink-secondary hover:text-ink disabled:opacity-40 cursor-pointer"
                        >
                          <Plus size={12} />
                        </button>
                      </div>

                      {!isComplete && (
                        <button
                          type="button"
                          onClick={() => onUpdateProgress(item, 100)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-electric-text hover:underline cursor-pointer"
                        >
                          <Check size={12} />
                          Mark complete
                        </button>
                      )}
                    </div>
                  </div>

                  {validUrl && (
                    <a
                      href={validUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline pt-1 border-t border-divider w-full"
                    >
                      Open resource
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
