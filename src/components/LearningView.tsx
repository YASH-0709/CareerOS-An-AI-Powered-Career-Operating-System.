import React from "react";
import { ArrowUpRight, BookOpen, GraduationCap, Pencil, Plus, Trash2 } from "lucide-react";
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
  const avgProgress = items.length
    ? Math.round(items.reduce((acc, i) => acc + i.progress, 0) / items.length)
    : 0;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-outline bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">
            Skills create possibilities
          </h2>
          <p className="text-sm text-ink-secondary mt-1 tabular-nums">
            {items.length} active learning paths · {avgProgress}% average completion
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

      {items.length === 0 ? (
        <div className="rounded-lg border border-outline bg-surface p-12 text-center">
          <GraduationCap size={26} className="mx-auto text-ink-muted mb-2" />
          <p className="text-sm font-semibold text-ink">
            Your learning tracker is empty
          </p>
          <p className="text-xs text-ink-secondary mt-1 mb-4">
            Add a course, textbook, or certification you are studying right now.
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenModal({ resource: "learning", title: "Add learning path" })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
          >
            <Plus size={14} /> Add first course
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const validUrl = safeExternalUrl(item.url);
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
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-ink-secondary">Progress</span>
                      <span className="font-mono font-semibold text-electric-text tabular-nums">
                        {item.progress}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={item.progress}
                      aria-label={`Progress for ${item.title}`}
                      onChange={(e) =>
                        onUpdateProgress(item, Number(e.target.value))
                      }
                      className="w-full accent-ocean cursor-pointer"
                    />
                  </div>

                  {validUrl && (
                    <a
                      href={validUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline"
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
