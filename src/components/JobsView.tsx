import React, { useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Columns3,
  List,
  ListPlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { request, safeExternalUrl } from "../api";
import type {
  ModalState,
  ModuleId,
  Opportunity,
  Profile,
  Project,
  ResourceType,
  Task,
} from "../types";

interface JobsViewProps {
  items: Opportunity[];
  profile: Profile;
  projects: Project[];
  tasks: Task[];
  onNavigate: (page: ModuleId) => void;
  onOpenModal: (modal: ModalState) => void;
  onUpdateStatus: (item: Opportunity, status: string) => void;
  onDeleteItem: (id: number) => void;
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
}

interface InterviewQuestion {
  question: string;
  focusArea: string;
  coachingTip: string;
}

type ViewMode = "pipeline" | "table";
type TypeFilter = "All" | "Internship" | "Job";

const STATUS_OPTIONS = [
  "Saved",
  "Interested",
  "Applied",
  "Shortlisted",
  "Completed",
  "Rejected",
] as const;

const PIPELINE_COLUMNS: Array<{
  id: string;
  label: string;
  statuses: string[];
}> = [
  { id: "saved", label: "Saved", statuses: ["Saved", "Interested"] },
  { id: "applied", label: "Applied", statuses: ["Applied"] },
  { id: "shortlisted", label: "Shortlisted", statuses: ["Shortlisted"] },
  { id: "closed", label: "Completed / Closed", statuses: ["Completed", "Rejected"] },
];

function getDaysUntil(deadline?: string): number | null {
  if (!deadline) return null;
  const parsed = new Date(`${deadline}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parsed.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getDeadlineBadge(deadline?: string): { text: string; tone: string } | null {
  const days = getDaysUntil(deadline);
  if (days === null || !deadline) return null;
  if (days < 0) {
    return { text: `Past due (${deadline})`, tone: "text-status-danger" };
  }
  if (days <= 3) {
    return { text: days === 0 ? "Due today" : `Due in ${days}d`, tone: "text-status-danger font-semibold" };
  }
  if (days <= 14) {
    return { text: `Due in ${days}d`, tone: "text-status-warn font-medium" };
  }
  return { text: `Due ${deadline}`, tone: "text-ink-muted" };
}

function getStatusTextTone(status: string): string {
  switch (status) {
    case "Shortlisted":
    case "Completed":
      return "text-status-ok";
    case "Applied":
      return "text-electric-text";
    case "Rejected":
      return "text-status-danger";
    default:
      return "text-ink-secondary";
  }
}

export function JobsView({
  items,
  profile,
  projects,
  tasks,
  onNavigate,
  onOpenModal,
  onUpdateStatus,
  onDeleteItem,
  onQuickAdd,
}: JobsViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("pipeline");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("All");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [showReadiness, setShowReadiness] = useState(false);

  const [rolePrompt, setRolePrompt] = useState("");
  const [prepBusy, setPrepBusy] = useState(false);
  const [prepError, setPrepError] = useState("");
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [taskAddedId, setTaskAddedId] = useState<number | null>(null);
  const prepRef = useRef<HTMLElement | null>(null);

  const completedProjects = projects.filter((p) => p.status === "Completed").length;
  const completedTasks = tasks.filter((t) => t.status === "Completed").length;

  const readinessChecks = [
    {
      label: "Identity ready",
      done: Boolean(profile.headline && profile.bio && profile.skills.length > 0),
      detail: profile.headline ? `${profile.skills.length} skills` : "Add headline & bio",
      actionPage: "Professional Identity" as ModuleId,
    },
    {
      label: "Portfolio proof",
      done: projects.length > 0,
      detail: `${completedProjects}/${projects.length} completed`,
      actionPage: "Build & Showcase" as ModuleId,
    },
    {
      label: "Roadmap momentum",
      done: completedTasks > 0,
      detail: `${completedTasks} tasks done`,
      actionPage: "Roadmap" as ModuleId,
    },
    {
      label: "Pipeline active",
      done: items.length > 0,
      detail: `${items.length} tracked`,
      actionPage: "Opportunities" as ModuleId,
    },
  ];
  const readyCount = readinessChecks.filter((r) => r.done).length;

  const stats = useMemo(() => {
    const applied = items.filter((i) => i.status === "Applied").length;
    const shortlisted = items.filter((i) => i.status === "Shortlisted").length;
    const dueSoon = items.filter((i) => {
      if (i.status === "Completed" || i.status === "Rejected") return false;
      const d = getDaysUntil(i.deadline);
      return d !== null && d >= 0 && d <= 14;
    }).length;
    return { total: items.length, applied, shortlisted, dueSoon };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== "All" && item.type !== typeFilter) return false;
      if (statusFilter !== "All" && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.organization} ${item.type} ${item.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, typeFilter, statusFilter]);

  async function runInterviewPrep(targetRole: string) {
    setPrepBusy(true);
    setPrepError("");
    try {
      const res = await request<{ questions: InterviewQuestion[] }>("/agent/assist", {
        method: "POST",
        body: JSON.stringify({
          mode: "interview",
          goal: targetRole.trim() || items[0]?.title || "Software Engineering Intern",
        }),
      });
      setQuestions(res.questions || []);
    } catch (err: unknown) {
      setPrepError(
        err instanceof Error ? err.message : "Could not generate interview questions."
      );
    } finally {
      setPrepBusy(false);
    }
  }

  function handlePrepSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runInterviewPrep(rolePrompt);
  }

  function handlePrepForRole(item: Opportunity) {
    const target = `${item.title}${item.organization ? ` at ${item.organization}` : ""}`;
    setRolePrompt(target);
    prepRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    void runInterviewPrep(target);
  }

  async function handleAddFollowUpTask(item: Opportunity) {
    await onQuickAdd("tasks", {
      title: `Follow up: ${item.title}${item.organization ? ` (${item.organization})` : ""}`,
      category: "Application",
      status: "Pending",
      due_date: item.deadline || "",
    });
    setTaskAddedId(item.id);
    window.setTimeout(() => {
      setTaskAddedId((prev) => (prev === item.id ? null : prev));
    }, 2000);
  }

  function handleEditRole(item: Opportunity) {
    onOpenModal({
      resource: "opportunities",
      title: "Edit role",
      editId: item.id,
      defaults: {
        title: item.title,
        organization: item.organization,
        type: item.type,
        deadline: item.deadline,
        link: item.link,
        status: item.status,
      },
    });
  }

  function openAddRoleModal() {
    onOpenModal({
      resource: "opportunities",
      title: "Add internship or job",
      defaults: { type: "Internship", status: "Saved" },
    });
  }

  return (
    <div className="space-y-5">
      {/* Compact Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Total roles", value: stats.total, tone: "text-ink" },
          { label: "Applied", value: stats.applied, tone: "text-electric-text" },
          { label: "Shortlisted", value: stats.shortlisted, tone: "text-status-ok" },
          {
            label: "Due in 14 days",
            value: stats.dueSoon,
            tone: stats.dueSoon > 0 ? "text-status-warn" : "text-ink-muted",
          },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-lg border border-outline bg-surface px-4 py-3.5"
          >
            <p className="text-[11px] font-medium text-ink-muted">{metric.label}</p>
            <p className={`font-display text-2xl font-bold tabular-nums mt-0.5 ${metric.tone}`}>
              {metric.value}
            </p>
          </div>
        ))}
      </section>

      {/* Toolbar: Search, Filters, View Toggle, Add Role */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search role or company..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-outline bg-surface text-ink focus:outline-none focus:border-ocean"
            />
          </div>

          <div className="inline-flex rounded-md border border-outline bg-surface p-0.5">
            {(["All", "Internship", "Job"] as TypeFilter[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 text-xs font-medium rounded-[4px] transition-colors cursor-pointer ${
                  typeFilter === t
                    ? "bg-surface-muted text-ink font-semibold"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-outline bg-surface text-ink cursor-pointer"
          >
            <option value="All">All statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-md border border-outline bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("pipeline")}
              aria-label="Pipeline view"
              title="Pipeline board"
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[4px] cursor-pointer ${
                viewMode === "pipeline"
                  ? "bg-surface-muted text-ink font-semibold"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Columns3 size={13} />
              <span className="hidden sm:inline">Board</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="Table view"
              title="Table view"
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[4px] cursor-pointer ${
                viewMode === "table"
                  ? "bg-surface-muted text-ink font-semibold"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <List size={13} />
              <span className="hidden sm:inline">List</span>
            </button>
          </div>

          <button
            type="button"
            onClick={openAddRoleModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus size={14} />
            Add role
          </button>
        </div>
      </section>

      {/* Main Roles Workspace */}
      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-outline bg-surface p-12 text-center">
          <BriefcaseBusiness size={26} className="mx-auto text-ink-muted mb-2.5" />
          <p className="text-sm font-semibold text-ink">
            No internships or jobs tracked yet
          </p>
          <p className="text-xs text-ink-secondary mt-1 mb-4 max-w-sm mx-auto">
            Add roles manually or parse recruiting emails directly from Gmail in Google Workspace.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={openAddRoleModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
            >
              <Plus size={14} />
              Track first role
            </button>
            <button
              type="button"
              onClick={() => onNavigate("Google Workspace")}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
            >
              Import from Gmail
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-lg border border-outline bg-surface p-8 text-center text-xs text-ink-secondary space-y-2">
          <p>No roles match your current filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setTypeFilter("All");
              setStatusFilter("All");
            }}
            className="underline text-electric-text cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : viewMode === "pipeline" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {PIPELINE_COLUMNS.map((col) => {
            const colItems = filteredItems.filter((item) => col.statuses.includes(item.status));
            return (
              <div
                key={col.id}
                className="rounded-lg border border-outline bg-surface-low/60 p-3 space-y-2.5 min-h-[160px]"
              >
                <div className="flex items-center justify-between px-1 pb-1 border-b border-divider">
                  <span className="text-xs font-semibold text-ink">{col.label}</span>
                  <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                    {colItems.length}
                  </span>
                </div>

                {colItems.length === 0 ? (
                  <p className="text-[11px] text-ink-muted text-center py-6">Empty</p>
                ) : (
                  <div className="space-y-2.5">
                    {colItems.map((item) => {
                      const validLink = safeExternalUrl(item.link);
                      const due = getDeadlineBadge(item.deadline);
                      return (
                        <article
                          key={item.id}
                          className="rounded-md border border-outline bg-surface p-3 space-y-2.5 hover:border-ocean/50 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[13px] font-semibold text-ink leading-snug break-words">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-ink-secondary truncate mt-0.5">
                                {item.organization || "Company"} · {item.type}
                              </p>
                            </div>
                            {validLink && (
                              <a
                                href={validLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open posting"
                                className="p-1 rounded text-ink-muted hover:text-electric-text shrink-0"
                              >
                                <ArrowUpRight size={14} />
                              </a>
                            )}
                          </div>

                          {due && (
                            <p className={`inline-flex items-center gap-1 text-[11px] ${due.tone}`}>
                              <CalendarClock size={12} />
                              {due.text}
                            </p>
                          )}

                          <div className="pt-2 border-t border-divider space-y-2">
                            <select
                              aria-label={`Stage for ${item.title}`}
                              value={item.status}
                              onChange={(e) => onUpdateStatus(item, e.target.value)}
                              className="w-full text-[11px] font-medium px-2 py-1 rounded border border-outline bg-canvas text-ink cursor-pointer"
                            >
                              {STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handlePrepForRole(item)}
                                  title="Generate interview prep"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                                >
                                  <Sparkles size={11} />
                                  Prep
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleAddFollowUpTask(item)}
                                  title="Add follow-up task"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                                >
                                  <ListPlus size={11} />
                                  {taskAddedId === item.id ? "Added" : "Task"}
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditRole(item)}
                                  title="Edit role"
                                  className="p-1 rounded text-ink-muted hover:text-ink cursor-pointer"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteItem(item.id)}
                                  title="Delete role"
                                  className="p-1 rounded text-ink-muted hover:text-status-danger cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-outline bg-surface overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-divider text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                <th className="py-2.5 px-4">Role &amp; Company</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Stage</th>
                <th className="py-2.5 px-3">Deadline</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-divider">
              {filteredItems.map((item) => {
                const validLink = safeExternalUrl(item.link);
                const due = getDeadlineBadge(item.deadline);
                return (
                  <tr key={item.id} className="hover:bg-surface-low/60 transition-colors">
                    <td className="py-3 px-4 min-w-[200px]">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-ink">{item.title}</span>
                        {validLink && (
                          <a
                            href={validLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-ink-muted hover:text-electric-text"
                            title="Open posting"
                          >
                            <ArrowUpRight size={13} />
                          </a>
                        )}
                      </div>
                      <p className="text-[11px] text-ink-secondary">
                        {item.organization || "Company"}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-xs text-ink-secondary whitespace-nowrap">
                      {item.type}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        aria-label={`Stage for ${item.title}`}
                        value={item.status}
                        onChange={(e) => onUpdateStatus(item, e.target.value)}
                        className={`text-xs font-medium px-2 py-1 rounded border border-outline bg-canvas cursor-pointer ${getStatusTextTone(item.status)}`}
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st} className="text-ink">
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-3 text-[11px] whitespace-nowrap tabular-nums">
                      {due ? <span className={due.tone}>{due.text}</span> : <span className="text-ink-muted">—</span>}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePrepForRole(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                        >
                          <Sparkles size={11} />
                          Prep
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAddFollowUpTask(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                        >
                          <ListPlus size={11} />
                          {taskAddedId === item.id ? "Added" : "Task"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditRole(item)}
                          title="Edit role"
                          className="p-1.5 rounded text-ink-muted hover:text-ink cursor-pointer"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          title="Delete role"
                          className="p-1.5 rounded text-ink-muted hover:text-status-danger cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Collapsible Application Readiness Checklist */}
      <section className="rounded-lg border border-outline bg-surface overflow-hidden">
        <button
          type="button"
          onClick={() => setShowReadiness((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-low/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-semibold text-ink">Application readiness</span>
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {readyCount}/{readinessChecks.length} complete
            </span>
          </div>
          {showReadiness ? (
            <ChevronUp size={15} className="text-ink-muted" />
          ) : (
            <ChevronDown size={15} className="text-ink-muted" />
          )}
        </button>

        {showReadiness && (
          <div className="border-t border-divider p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {readinessChecks.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onNavigate(item.actionPage)}
                className="text-left rounded-md border border-divider bg-canvas px-3.5 py-3 hover:border-ocean/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1">
                  {item.done ? (
                    <CheckCircle2 size={14} className="text-status-ok shrink-0" />
                  ) : (
                    <CircleDashed size={14} className="text-ink-muted shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-ink">{item.label}</span>
                </div>
                <p className="text-[11px] text-ink-muted pl-5 tabular-nums">{item.detail}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* AI Interview Preparation */}
      <section
        ref={prepRef}
        className="rounded-lg border border-outline bg-surface p-5 space-y-4 scroll-mt-20"
      >
        <div>
          <h3 className="font-display text-base font-semibold text-ink">
            Interview preparation
          </h3>
          <p className="text-xs text-ink-secondary mt-0.5">
            Generate practice questions tailored to your projects and any tracked role above.
          </p>
        </div>

        <form onSubmit={handlePrepSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={rolePrompt}
            onChange={(e) => setRolePrompt(e.target.value)}
            placeholder={
              items[0]?.title
                ? `e.g. ${items[0].title} at ${items[0].organization || "target company"}`
                : "e.g. Software Engineering Intern"
            }
            className="flex-1 px-3 py-2 text-xs rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:border-ocean"
          />
          <button
            type="submit"
            disabled={prepBusy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles size={13} />
            {prepBusy ? "Generating..." : "Generate questions"}
          </button>
        </form>

        {prepError && <p className="text-xs text-status-danger">{prepError}</p>}

        {questions.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {questions.map((q, idx) => (
              <div
                key={idx}
                className="rounded-md border border-divider bg-canvas p-4 space-y-1.5"
              >
                <p className="text-[11px] font-semibold text-electric-text">
                  {q.focusArea}
                </p>
                <p className="text-xs font-semibold text-ink leading-snug">
                  {q.question}
                </p>
                <p className="text-[11px] text-ink-secondary leading-relaxed pt-1.5 border-t border-divider">
                  {q.coachingTip}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
