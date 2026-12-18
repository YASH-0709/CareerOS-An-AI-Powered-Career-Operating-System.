import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  FolderKanban,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { request } from "../api";
import type {
  ModalState,
  ModuleId,
  Profile,
  Project,
  ResourceType,
  SuggestedAction,
  Task,
} from "../types";

interface RoadmapViewProps {
  tasks: Task[];
  projects: Project[];
  profile: Profile;
  onNavigate: (page: ModuleId) => void;
  onOpenModal: (modal: ModalState) => void;
  onToggleTask: (task: Task, status: string) => void;
  onDeleteTask: (id: number) => void;
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
}

type PaceKey = "light" | "balanced" | "sprint";

interface PhaseConfig {
  id: string;
  weeks: string;
  title: string;
  categories: string[];
  targetModule: ModuleId;
  focusPrompt: string;
}

interface GeneratedTask {
  title: string;
  category: string;
  due_date?: string;
}

const PHASES: PhaseConfig[] = [
  {
    id: "1",
    weeks: "Weeks 1–2",
    title: "Discover & Foundations",
    categories: ["Roadmap", "Career"],
    targetModule: "Discover",
    focusPrompt: "Clarify direction, set weekly rhythm, and sharpen core fundamentals.",
  },
  {
    id: "2",
    weeks: "Weeks 3–6",
    title: "Core Stack & APIs",
    categories: ["Learning"],
    targetModule: "Learn & Upskill",
    focusPrompt: "Close technical skill gaps through focused coursework and guided drills.",
  },
  {
    id: "3",
    weeks: "Weeks 7–8",
    title: "Build & Showcase",
    categories: ["Project"],
    targetModule: "Build & Showcase",
    focusPrompt: "Ship tangible portfolio proof and publish clean technical documentation.",
  },
  {
    id: "4",
    weeks: "Weeks 9–10",
    title: "Applications & Mocks",
    categories: ["Application"],
    targetModule: "Internships & Jobs",
    focusPrompt: "Finalize resume evidence, submit targeted applications, and practice interviews.",
  },
];

const PACE_CONFIG: Record<
  PaceKey,
  { label: string; hours: number; weeksFactor: number; summary: string }
> = {
  light: {
    label: "Light · 3h",
    hours: 3,
    weeksFactor: 1.5,
    summary: "Steady 3 hrs/week cadence suited for heavy exam periods.",
  },
  balanced: {
    label: "Balanced · 6h",
    hours: 6,
    weeksFactor: 1,
    summary: "Balanced 6 hrs/week rhythm across coursework, building, and outreach.",
  },
  sprint: {
    label: "Sprint · 10h",
    hours: 10,
    weeksFactor: 0.65,
    summary: "High-intensity 10 hrs/week sprint to accelerate internship readiness.",
  },
};

function categoryToModule(category: string): ModuleId {
  switch (category) {
    case "Learning":
      return "Learn & Upskill";
    case "Project":
      return "Build & Showcase";
    case "Application":
      return "Internships & Jobs";
    case "Career":
      return "Professional Identity";
    default:
      return "Discover";
  }
}

export function RoadmapView({
  tasks,
  projects,
  profile,
  onNavigate,
  onOpenModal,
  onToggleTask,
  onDeleteTask,
  onQuickAdd,
}: RoadmapViewProps) {
  const [pace, setPace] = useState<PaceKey>("balanced");
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");

  const [aiGoal, setAiGoal] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [generated, setGenerated] = useState<GeneratedTask[]>([]);
  const [addedIndices, setAddedIndices] = useState<Record<number, boolean>>({});

  const [railPrompt, setRailPrompt] = useState("");
  const [railBusy, setRailBusy] = useState(false);
  const [railReply, setRailReply] = useState<{
    answer: string;
    suggestedActions?: SuggestedAction[];
  } | null>(null);
  const [railApplied, setRailApplied] = useState<Record<number, boolean>>({});
  const [imgFailed, setImgFailed] = useState(false);

  const activePhase = useMemo(
    () => PHASES.find((p) => p.id === selectedPhaseId) || null,
    [selectedPhaseId]
  );

  const phaseStats = useMemo(() => {
    return PHASES.map((phase) => {
      const phaseTasks = tasks.filter((t) => phase.categories.includes(t.category));
      const done = phaseTasks.filter((t) => t.status === "Completed").length;
      return {
        ...phase,
        total: phaseTasks.length,
        done,
        isComplete: phaseTasks.length > 0 && done === phaseTasks.length,
      };
    });
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      const matchPhase =
        !activePhase || activePhase.categories.includes(t.category);
      const matchStatus = statusFilter === "All" || t.status === statusFilter;
      const matchQuery =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return matchPhase && matchStatus && matchQuery;
    });
  }, [tasks, activePhase, statusFilter, query]);

  const statusCounts = useMemo(() => {
    const inScope = activePhase
      ? tasks.filter((t) => activePhase.categories.includes(t.category))
      : tasks;
    return {
      All: inScope.length,
      Pending: inScope.filter((t) => t.status === "Pending").length,
      "In Progress": inScope.filter((t) => t.status === "In Progress").length,
      Completed: inScope.filter((t) => t.status === "Completed").length,
    } as Record<string, number>;
  }, [tasks, activePhase]);

  const completedTotal = tasks.filter((t) => t.status === "Completed").length;
  const remainingTotal = Math.max(0, tasks.length - completedTotal);
  const readinessPct = tasks.length
    ? Math.round((completedTotal / tasks.length) * 100)
    : 0;

  // Compute dynamic ETA based on remaining tasks & selected weekly pace
  const etaLabel = useMemo(() => {
    const baseDays = Math.max(7, remainingTotal * 5);
    const adjustedDays = Math.round(baseDays * PACE_CONFIG[pace].weeksFactor);
    const target = new Date();
    target.setDate(target.getDate() + adjustedDays);
    return target.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }, [remainingTotal, pace]);

  const featuredProject = useMemo(() => {
    return projects.find((p) => p.status === "Completed") || projects[0] || null;
  }, [projects]);

  async function handleGenerateRoadmap(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const goalText =
      aiGoal.trim() ||
      (activePhase
        ? `${activePhase.title}: ${activePhase.focusPrompt}`
        : `Complete ${profile.headline || "my target internship"} at ${PACE_CONFIG[pace].hours}h/week`);

    setAiBusy(true);
    setAiError("");
    setAddedIndices({});
    try {
      const data = await request<{ tasks: GeneratedTask[] }>("/agent/assist", {
        method: "POST",
        body: JSON.stringify({ mode: "roadmap", goal: goalText }),
      });
      setGenerated(data.tasks || []);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : "Could not generate roadmap steps.");
    } finally {
      setAiBusy(false);
    }
  }

  async function addGeneratedTask(task: GeneratedTask, idx: number) {
    await onQuickAdd("tasks", {
      title: task.title,
      category: task.category || "Roadmap",
      due_date: task.due_date || "",
      status: "Pending",
    });
    setAddedIndices((prev) => ({ ...prev, [idx]: true }));
  }

  async function handleRailAgentSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = railPrompt.trim();
    if (!text || railBusy) return;
    setRailBusy(true);
    setRailApplied({});
    try {
      const contextualMessage = `[Roadmap Split-Rail Context: Weekly Pace=${PACE_CONFIG[pace].label}, Active Phase=${
        activePhase ? activePhase.title : "All Phases"
      }, Completion=${completedTotal}/${tasks.length}] ${text}`;
      const res = await request<{
        answer: string;
        suggestedActions?: SuggestedAction[];
      }>("/agent", {
        method: "POST",
        body: JSON.stringify({ message: contextualMessage }),
      });
      setRailReply(res);
      setRailPrompt("");
    } catch (err: unknown) {
      setRailReply({
        answer:
          err instanceof Error
            ? err.message
            : "Could not reach AI Career Agent.",
      });
    } finally {
      setRailBusy(false);
    }
  }

  async function applyRailSuggestion(action: SuggestedAction, idx: number) {
    if (action.resource === "tasks") {
      await onQuickAdd("tasks", {
        title: action.title,
        category: activePhase?.categories[0] || "Roadmap",
        status: "Pending",
        due_date: "",
      });
    } else if (action.resource === "learning") {
      await onQuickAdd("learning", {
        title: action.title,
        provider: action.detail || "Roadmap Recommendation",
        progress: 0,
        url: "",
      });
    } else if (action.resource === "projects") {
      await onQuickAdd("projects", {
        title: action.title,
        description: action.detail || "",
        tech_stack: profile.skills.slice(0, 4).join(", "),
        status: "Planned",
        link: "",
      });
    } else {
      await onQuickAdd("opportunities", {
        title: action.title,
        organization: action.detail || "",
        type: "Internship",
        status: "Saved",
        deadline: "",
        link: "",
      });
    }
    setRailApplied((prev) => ({ ...prev, [idx]: true }));
  }

  return (
    <div className="space-y-8 pb-24">
      {/* Top Intro & Weekly Pace Segmented Bar */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold text-electric-text">
            2. Roadmap · Semester Studio Plan
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            {profile.headline
              ? `Pathway for ${profile.headline.split("·")[0].trim()}`
              : "10 weeks to internship readiness."}
          </h2>
          <p className="text-sm sm:text-base text-ink-secondary">
            Follow your phased sprint rail on the left, or adjust your weekly cadence to rebalance ETA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            className="bg-surface border border-outline rounded-lg p-1.5 flex items-center gap-1"
            role="group"
            aria-label="Weekly pace"
          >
            {(["light", "balanced", "sprint"] as PaceKey[]).map((key) => {
              const active = pace === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPace(key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-ocean text-ocean-contrast"
                      : "text-ink-secondary hover:bg-surface-low"
                  }`}
                >
                  {PACE_CONFIG[key].label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenModal({
                resource: "tasks",
                title: "Add roadmap milestone",
                defaults: activePhase
                  ? { category: activePhase.categories[0] }
                  : undefined,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={16} />
            Add milestone
          </button>
        </div>
      </section>

      {/* Split Rail (Left 4 Cols) + Active Milestones Stream (Right 8 Cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Vertical Phase Rail */}
        <aside className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1 pb-1">
            <span className="text-xs font-semibold text-ink-secondary">
              Journey phases
            </span>
            <div className="flex items-center gap-3">
              {selectedPhaseId !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedPhaseId("all")}
                  className="text-xs font-medium text-electric-text hover:underline cursor-pointer"
                >
                  Show all
                </button>
              )}
              <span className="font-mono text-xs font-medium text-electric-text tabular-nums">
                ETA {etaLabel}
              </span>
            </div>
          </div>

          {phaseStats.map((phase) => {
            const isActive = selectedPhaseId === phase.id;
            return (
              <button
                key={phase.id}
                type="button"
                onClick={() =>
                  setSelectedPhaseId(isActive ? "all" : phase.id)
                }
                className={`w-full text-left p-4 rounded-lg transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                  isActive
                    ? "border-2 border-ocean bg-electric-soft/55"
                    : phase.isComplete
                    ? "border border-outline bg-surface-low hover:border-electric"
                    : "border border-outline bg-surface hover:border-electric"
                }`}
              >
                <div className="min-w-0">
                  <p
                    className={`font-mono text-xs tabular-nums ${
                      isActive || phase.isComplete
                        ? "text-electric-text"
                        : "text-ink-secondary"
                    }`}
                  >
                    {phase.weeks}
                    {isActive ? " · Selected" : ""}
                  </p>
                  <p className="font-display text-sm font-semibold text-ink mt-0.5 truncate">
                    {phase.title}
                  </p>
                </div>

                {phase.isComplete ? (
                  <CheckCircle2
                    size={18}
                    className="text-electric-text shrink-0"
                  />
                ) : (
                  <span className="font-mono text-xs font-medium text-electric-text tabular-nums shrink-0">
                    {phase.done}/{phase.total}
                  </span>
                )}
              </button>
            );
          })}

          {/* Pace Summary Card */}
          <div className="mt-4 rounded-lg border border-outline bg-surface-low p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Overall readiness
              </span>
              <span className="font-mono font-semibold text-electric-text tabular-nums">
                {readinessPct}%
              </span>
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {PACE_CONFIG[pace].summary}
            </p>
          </div>
        </aside>

        {/* Right Milestone Stream */}
        <div className="lg:col-span-8 space-y-4">
          {/* AI Phase Focus Banner */}
          <div className="rounded-lg border border-outline bg-surface p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Sparkles
                size={18}
                className="text-electric-text shrink-0 mt-0.5"
              />
              <div>
                <p className="text-xs font-semibold text-electric-text">
                  AI Career Agent ·{" "}
                  {activePhase ? activePhase.title : "All Phases Focus"}
                </p>
                <p className="text-sm text-ink-secondary mt-0.5">
                  {activePhase
                    ? activePhase.focusPrompt
                    : remainingTotal > 0
                    ? `${remainingTotal} active milestones remaining at ${PACE_CONFIG[pace].hours}h/week (projected completion ${etaLabel}).`
                    : "All current milestones completed — generate your next sprint below."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleGenerateRoadmap()}
              disabled={aiBusy}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles size={13} className="text-electric-text" />
              {aiBusy ? "Planning..." : "Generate AI steps"}
            </button>
          </div>

          {/* Inline AI Generated Preview (when triggered) */}
          {(aiError || generated.length > 0) && (
            <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-ink">
                  Suggested milestones
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setGenerated([]);
                    setAiError("");
                  }}
                  className="text-xs text-ink-secondary hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              {aiError && (
                <p className="text-xs text-status-danger">
                  {aiError}
                </p>
              )}
              <div className="divide-y divide-divider">
                {generated.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">
                        {item.title}
                      </p>
                      <p className="text-xs text-ink-secondary tabular-nums">
                        {item.category}
                        {item.due_date ? ` · Target ${item.due_date}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={addedIndices[idx]}
                      onClick={() => addGeneratedTask(item, idx)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {addedIndices[idx] ? (
                        <>
                          <Check size={13} /> Added
                        </>
                      ) : (
                        <>
                          <Plus size={13} /> Add to rail
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-xs">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter milestones..."
                className="w-full pl-9 pr-8 py-2 text-sm rounded-lg bg-surface border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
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
              {["All", "Pending", "In Progress", "Completed"].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    statusFilter === tab
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {tab} ({statusCounts[tab] ?? 0})
                </button>
              ))}
            </div>
          </div>

          {/* Milestone Action Cards */}
          {filteredTasks.length === 0 ? (
            <div className="rounded-lg border border-outline bg-surface p-10 text-center">
              <Target size={24} className="mx-auto text-ink-muted mb-2" />
              <p className="text-sm font-semibold text-ink">
                No milestones in this view
              </p>
              <p className="text-xs text-ink-secondary mt-1 mb-4">
                Add a custom milestone or switch phases on the left rail.
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenModal({
                    resource: "tasks",
                    title: "Add roadmap milestone",
                    defaults: activePhase
                      ? { category: activePhase.categories[0] }
                      : undefined,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
              >
                <Plus size={14} /> Add milestone
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((task) => {
                const isDone = task.status === "Completed";
                const linkedModule = categoryToModule(task.category);
                return (
                  <article
                    key={task.id}
                    className="rounded-lg border border-outline bg-surface p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <label className="flex items-start gap-3 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={() =>
                            onToggleTask(task, isDone ? "Pending" : "Completed")
                          }
                          className="mt-1 h-4 w-4 rounded border-ink-muted accent-ocean cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <h3
                            className={`font-display text-base font-semibold ${
                              isDone
                                ? "line-through text-ink-muted"
                                : "text-ink"
                            }`}
                          >
                            {task.title}
                          </h3>
                          <p className="text-xs text-ink-secondary mt-1 tabular-nums">
                            {linkedModule}
                            {task.due_date ? ` · Due ${task.due_date}` : ""}
                            {` · ${task.status}`}
                          </p>
                        </div>
                      </label>

                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          aria-label={`Status for ${task.title}`}
                          value={task.status}
                          onChange={(e) => onToggleTask(task, e.target.value)}
                          className="text-xs font-medium px-2.5 py-1 rounded-md bg-canvas border border-outline text-ink cursor-pointer"
                        >
                          <option value="Pending">Pending</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                        </select>
                        <button
                          type="button"
                          title="Edit milestone"
                          onClick={() =>
                            onOpenModal({
                              resource: "tasks",
                              title: "Edit milestone",
                              editId: task.id,
                              defaults: {
                                title: task.title,
                                category: task.category,
                                due_date: task.due_date,
                                status: task.status,
                              },
                            })
                          }
                          className="p-1.5 rounded-md text-ink-secondary hover:bg-surface-low cursor-pointer"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          title="Delete milestone"
                          onClick={() => onDeleteTask(task.id)}
                          className="p-1.5 rounded-md text-ink-secondary hover:text-status-danger hover:bg-status-danger-bg/40 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <footer className="pt-3 border-t border-divider flex items-center justify-between gap-3">
                      <span className="font-mono text-xs text-electric-text tabular-nums">
                        {PACE_CONFIG[pace].hours}h/wk pace · Linked to {linkedModule}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate(linkedModule)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isDone ? "Review in module" : "Open sprint"}
                        <ArrowRight size={13} />
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}

          {/* Connected Project Proof Milestone Card */}
          {featuredProject && (
            <article className="rounded-lg border border-outline bg-surface p-5 flex flex-col sm:flex-row items-start gap-4">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/roadmap_project_preview_1796226482601.jpg"
                  alt={`${featuredProject.title} showcase preview`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full sm:w-44 h-28 rounded-md object-cover border border-outline shrink-0"
                />
              ) : (
                <div className="w-full sm:w-44 h-28 rounded-md border border-outline bg-surface-low flex flex-col items-center justify-center text-center p-3 shrink-0">
                  <FolderKanban size={20} className="text-electric-text mb-1" />
                  <span className="text-[11px] font-medium text-ink-secondary line-clamp-2">
                    {featuredProject.title}
                  </span>
                </div>
              )}

              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-ink truncate">
                    {featuredProject.title}
                  </h3>
                  <span className="text-xs font-semibold text-electric-text shrink-0">
                    {featuredProject.status}
                  </span>
                </div>
                <p className="text-sm text-ink-secondary line-clamp-2">
                  {featuredProject.description ||
                    "Synced from Build & Showcase. Export as part of your Career Profile PDF."}
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-ink-muted">
                    {featuredProject.tech_stack || "Portfolio proof"}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate("Professional Identity")}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline cursor-pointer"
                  >
                    Publish in Professional Identity
                    <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            </article>
          )}
        </div>
      </section>

      {/* Persistent AI Career Agent Rail Bar (sticky on desktop, inline on mobile to preserve viewport height) */}
      <div className="md:sticky md:bottom-3 z-20 space-y-2">
        {railReply && (
          <div className="rounded-lg border border-outline bg-surface p-4 shadow-lg space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Sparkles size={16} className="text-electric-text shrink-0 mt-0.5" />
                <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                  {railReply.answer}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close agent reply"
                onClick={() => setRailReply(null)}
                className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {railReply.suggestedActions && railReply.suggestedActions.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-divider">
                {railReply.suggestedActions.map((act, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={railApplied[idx]}
                    onClick={() => applyRailSuggestion(act, idx)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-electric-text/30 bg-electric-soft/85 text-electric-text disabled:opacity-50 cursor-pointer"
                  >
                    {railApplied[idx] ? <Check size={13} /> : <Plus size={13} />}
                    {railApplied[idx] ? `Saved: ${act.title}` : act.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <form
          onSubmit={handleRailAgentSubmit}
          className="rounded-lg border border-outline bg-canvas/95 backdrop-blur-sm p-2.5 flex items-center gap-2.5 shadow-md"
        >
          <div className="relative flex-1 flex items-center">
            <Sparkles
              size={16}
              className="absolute left-3 text-electric-text pointer-events-none"
            />
            <input
              type="text"
              value={railPrompt}
              onChange={(e) => setRailPrompt(e.target.value)}
              disabled={railBusy}
              placeholder="Ask AI Career Agent to adjust your split-rail plan..."
              className="w-full rounded-md border border-outline bg-surface pl-9 pr-4 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-ocean"
            />
          </div>
          <button
            type="submit"
            disabled={railBusy || !railPrompt.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm font-semibold bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send size={15} />
            <span>{railBusy ? "Adjusting..." : "Ask Agent"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
