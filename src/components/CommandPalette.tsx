import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Compass,
  FolderKanban,
  GraduationCap,
  Moon,
  Plus,
  Rocket,
  Search,
  Sun,
  Target,
  X,
} from "lucide-react";
import type {
  LearningItem,
  ModalState,
  ModuleId,
  Opportunity,
  Project,
  Task,
} from "../types";

export interface CommandPaletteModuleItem {
  id: ModuleId;
  group: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  modules: CommandPaletteModuleItem[];
  currentModule: ModuleId;
  tasks: Task[];
  projects: Project[];
  learning: LearningItem[];
  opportunities: Opportunity[];
  dark: boolean;
  onSelectModule: (page: ModuleId) => void;
  onOpenModal: (modal: ModalState) => void;
  onToggleTheme: () => void;
}

interface PaletteEntry {
  key: string;
  section: string;
  label: string;
  meta: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  modules,
  currentModule,
  tasks,
  projects,
  learning,
  opportunities,
  dark,
  onSelectModule,
  onOpenModal,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteEntry[] = [];

    const quickActions: PaletteEntry[] = [
      {
        key: "act-task",
        section: "Quick actions",
        label: "Add roadmap milestone",
        meta: "Tasks & Milestones",
        icon: Plus,
        run: () => {
          onOpenModal({ resource: "tasks", title: "Add roadmap milestone" });
          onClose();
        },
      },
      {
        key: "act-project",
        section: "Quick actions",
        label: "Add portfolio project",
        meta: "Build & Showcase",
        icon: Plus,
        run: () => {
          onOpenModal({ resource: "projects", title: "Add portfolio project" });
          onClose();
        },
      },
      {
        key: "act-learning",
        section: "Quick actions",
        label: "Add learning path",
        meta: "Learn & Upskill",
        icon: Plus,
        run: () => {
          onOpenModal({ resource: "learning", title: "Add learning path" });
          onClose();
        },
      },
      {
        key: "act-opportunity",
        section: "Quick actions",
        label: "Save opportunity or internship",
        meta: "Opportunities",
        icon: Plus,
        run: () => {
          onOpenModal({ resource: "opportunities", title: "Save opportunity" });
          onClose();
        },
      },
      {
        key: "act-theme",
        section: "Quick actions",
        label: dark ? "Switch to light theme" : "Switch to dark theme",
        meta: "Appearance",
        icon: dark ? Sun : Moon,
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    for (const mod of modules) {
      if (
        !q ||
        mod.id.toLowerCase().includes(q) ||
        mod.group.toLowerCase().includes(q) ||
        mod.subtitle.toLowerCase().includes(q)
      ) {
        list.push({
          key: `mod-${mod.id}`,
          section: "Workspace modules",
          label: mod.id,
          meta: mod.id === currentModule ? `${mod.group} · Active` : mod.group,
          icon: mod.icon,
          run: () => {
            onSelectModule(mod.id);
            onClose();
          },
        });
      }
    }

    for (const act of quickActions) {
      if (
        !q ||
        act.label.toLowerCase().includes(q) ||
        act.meta.toLowerCase().includes(q)
      ) {
        list.push(act);
      }
    }

    if (q) {
      for (const task of tasks) {
        if (
          task.title.toLowerCase().includes(q) ||
          task.category.toLowerCase().includes(q)
        ) {
          list.push({
            key: `task-${task.id}`,
            section: "Roadmap tasks",
            label: task.title,
            meta: `${task.category} · ${task.status}`,
            icon: Target,
            run: () => {
              onSelectModule("Roadmap");
              onClose();
            },
          });
        }
      }

      for (const proj of projects) {
        if (
          proj.title.toLowerCase().includes(q) ||
          proj.tech_stack.toLowerCase().includes(q)
        ) {
          list.push({
            key: `proj-${proj.id}`,
            section: "Projects",
            label: proj.title,
            meta: proj.tech_stack || proj.status,
            icon: FolderKanban,
            run: () => {
              onSelectModule("Build & Showcase");
              onClose();
            },
          });
        }
      }

      for (const item of learning) {
        if (
          item.title.toLowerCase().includes(q) ||
          item.provider.toLowerCase().includes(q)
        ) {
          list.push({
            key: `learn-${item.id}`,
            section: "Learning paths",
            label: item.title,
            meta: `${item.provider || "Course"} · ${item.progress}%`,
            icon: GraduationCap,
            run: () => {
              onSelectModule("Learn & Upskill");
              onClose();
            },
          });
        }
      }

      for (const opp of opportunities) {
        if (
          opp.title.toLowerCase().includes(q) ||
          opp.organization.toLowerCase().includes(q)
        ) {
          list.push({
            key: `opp-${opp.id}`,
            section: "Opportunities",
            label: opp.title,
            meta: `${opp.organization || opp.type} · ${opp.status}`,
            icon: opp.type === "Internship" || opp.type === "Job" ? Compass : Rocket,
            run: () => {
              onSelectModule(
                opp.type === "Internship" || opp.type === "Job"
                  ? "Internships & Jobs"
                  : "Opportunities"
              );
              onClose();
            },
          });
        }
      }
    }

    return list.slice(0, 18);
  }, [
    query,
    modules,
    currentModule,
    tasks,
    projects,
    learning,
    opportunities,
    dark,
    onSelectModule,
    onOpenModal,
    onToggleTheme,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (entries.length ? (i + 1) % entries.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) =>
          entries.length ? (i - 1 + entries.length) % entries.length : 0
        );
      } else if (e.key === "Enter" && entries[activeIndex]) {
        e.preventDefault();
        entries[activeIndex].run();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, entries, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-canvas/75 backdrop-blur-xs flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick navigation and search"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-lg border border-outline bg-surface shadow-xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-divider">
          <Search size={16} className="text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a module, search tasks, projects, courses, or run an action..."
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="p-1 rounded text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto careeros-scroll divide-y divide-divider">
          {entries.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-ink-muted">
              No matching modules, actions, or saved workspace items.
            </div>
          ) : (
            entries.map((entry, idx) => {
              const Icon = entry.icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={entry.run}
                  className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected ? "bg-electric-soft/75" : "hover:bg-surface-low"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      size={15}
                      className={`shrink-0 ${
                        isSelected ? "text-electric-text" : "text-ink-muted"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">
                        {entry.label}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate">
                        {entry.section} · {entry.meta}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    size={13}
                    className={`shrink-0 transition-opacity ${
                      isSelected ? "opacity-100 text-electric-text" : "opacity-0"
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-divider bg-surface-low flex items-center justify-between text-[11px] text-ink-muted">
          <span>Use ↑ ↓ arrows and Enter to jump</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
