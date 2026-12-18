import React from "react";
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  Compass,
  FolderKanban,
  GraduationCap,
  Plus,
  Rocket,
  Sparkles,
  Target,
  UserRound,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  DashboardSummary,
  LearningItem,
  ModalState,
  ModuleId,
  Opportunity,
  Profile,
  Task,
} from "../types";
import { D3ProgressRing } from "./D3ProgressRing";

interface OverviewViewProps {
  dash: DashboardSummary;
  tasks: Task[];
  learning: LearningItem[];
  opportunities: Opportunity[];
  profile: Profile;
  onNavigate: (page: ModuleId) => void;
  onOpenModal: (modal: ModalState) => void;
  onToggleTask: (task: Task, status: string) => void;
}

export function OverviewView({
  dash,
  tasks,
  learning,
  opportunities,
  profile,
  onNavigate,
  onOpenModal,
  onToggleTask,
}: OverviewViewProps) {
  const completionPct = dash.taskCount
    ? Math.round((dash.completed / dash.taskCount) * 100)
    : 0;

  const categoryData = ["Roadmap", "Learning", "Project", "Career", "Application"].map(
    (cat) => {
      const subset = tasks.filter((t) => t.category === cat);
      const done = subset.filter((t) => t.status === "Completed").length;
      return {
        category: cat,
        Total: subset.length,
        Completed: done,
      };
    }
  );

  const hasChartData = categoryData.some((d) => d.Total > 0);

  const toLocalDateKey = (raw?: string): string | null => {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
      ? `${trimmed.replace(" ", "T")}Z`
      : trimmed;
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) return null;
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(parsed.getDate()).padStart(2, "0")}`;
  };

  const last7DaysData = (() => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
      if (task.status !== "Completed") continue;
      const key =
        toLocalDateKey(task.completed_at) ||
        toLocalDateKey(task.created_at) ||
        toLocalDateKey(task.due_date);
      if (key) {
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }

    const days: Array<{
      dateKey: string;
      label: string;
      fullDate: string;
      Completed: number;
    }> = [];

    const today = new Date();
    for (let offset = 6; offset >= 0; offset--) {
      const dt = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - offset
      );
      const dateKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(dt.getDate()).padStart(2, "0")}`;
      days.push({
        dateKey,
        label:
          offset === 0
            ? "Today"
            : dt.toLocaleDateString("en-US", { weekday: "short" }),
        fullDate: dt.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
        }),
        Completed: counts.get(dateKey) || 0,
      });
    }
    return days;
  })();

  const weeklyCompletedCount = last7DaysData.reduce(
    (sum, item) => sum + item.Completed,
    0
  );
  const todayCompletedCount =
    last7DaysData[last7DaysData.length - 1]?.Completed ?? 0;

  const blocks: Array<{
    num: string;
    page: ModuleId;
    question: string;
    summary: string;
    stat: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }> = [
    {
      num: "01",
      page: "Discover",
      question: "Where should I start?",
      summary: "Explore domains and match strengths to career tracks.",
      stat: profile.interests.length
        ? `${profile.interests.length} interests set`
        : "Set interests",
      icon: Compass,
    },
    {
      num: "02",
      page: "Roadmap",
      question: "What is next?",
      summary: "Follow your split-rail milestones at your chosen weekly pace.",
      stat: `${dash.completed}/${dash.taskCount} tasks done`,
      icon: Target,
    },
    {
      num: "03",
      page: "Learn & Upskill",
      question: "What should I learn?",
      summary: "Track courses, fundamentals, and completion progress.",
      stat: learning.length
        ? `${dash.avgLearningProgress}% avg progress`
        : "No courses yet",
      icon: GraduationCap,
    },
    {
      num: "04",
      page: "Build & Showcase",
      question: "What can I create?",
      summary: "Turn coursework into tangible portfolio proof.",
      stat: `${dash.projectCount} projects`,
      icon: FolderKanban,
    },
    {
      num: "05",
      page: "Opportunities",
      question: "Where can I participate?",
      summary: "Organize hackathons, scholarships, and fellowships.",
      stat: `${opportunities.length} saved`,
      icon: Rocket,
    },
    {
      num: "06",
      page: "Professional Identity",
      question: "How do I present myself?",
      summary: "Shape your bio, skills, and export a formatted Career PDF.",
      stat: profile.headline ? "Headline ready" : "Profile incomplete",
      icon: UserRound,
    },
    {
      num: "07",
      page: "Internships & Jobs",
      question: "How do I get selected?",
      summary: "Prepare interviews and track active applications.",
      stat: `${
        opportunities.filter((o) => o.type === "Internship" || o.type === "Job").length
      } roles tracked`,
      icon: BriefcaseBusiness,
    },
    {
      num: "08",
      page: "AI Career Agent",
      question: "Make everything connected",
      summary: "Reason across your profile, projects, and roadmap.",
      stat: "Context aware",
      icon: Sparkles,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Primary Hero Strip */}
      <section className="relative isolate overflow-hidden rounded-lg border border-outline bg-auth-hero text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <img
          src="/assets/aistudio/Untitled_design_fefd9504.jpg"
          alt="Student working at a desk with a laptop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#1A1510]/92 via-[#201A14]/84 to-[#201A14]/66"
        />

        <div className="relative z-10 max-w-2xl space-y-3.5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
            Turn curiosity into{" "}
            <span className="text-[#F6DF87]">real opportunities.</span>
          </h2>
          <p className="text-sm sm:text-base text-[#EAE3D7] leading-relaxed">
            Every update across your split-rail roadmap, coursework, and projects informs your professional identity and AI Career Agent.
          </p>
          <div className="border-y border-white/25 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs font-medium text-[#FAF8F5] tabular-nums">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Target size={13} className="text-[#F6DF87]" aria-hidden="true" />
              <span>
                {dash.completed}/{dash.taskCount} tasks done
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <FolderKanban size={13} className="text-[#F6DF87]" aria-hidden="true" />
              <span>{dash.projectCount} projects built</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <GraduationCap size={13} className="text-[#F6DF87]" aria-hidden="true" />
              <span>{dash.avgLearningProgress}% learning avg</span>
            </span>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate("Roadmap")}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#F6DF87] hover:bg-[#FBE8A0] text-[#1A1510] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open split-rail roadmap
            <ArrowRight size={16} />
          </button>
          <button
            type="button"
            onClick={() => onNavigate("AI Career Agent")}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md border border-white/30 bg-white/10 hover:bg-white/20 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ask AI Agent
          </button>
        </div>
      </section>

      {/* 4-Column Metric Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-lg border border-outline bg-surface p-5">
          <div className="flex items-center justify-between text-ink-secondary mb-3">
            <span className="text-sm font-medium">Roadmap tasks</span>
            <Target size={18} className="text-electric-text" />
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="font-display text-3xl font-bold text-ink tabular-nums">
                {dash.taskCount}
              </div>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                {dash.completed} completed · {completionPct}% done
              </p>
            </div>
            <D3ProgressRing
              completed={dash.completed}
              total={dash.taskCount}
              size={54}
              strokeWidth={5}
            />
          </div>
        </div>

        <div className="rounded-lg border border-outline bg-surface p-5">
          <div className="flex items-center justify-between text-ink-secondary mb-3">
            <span className="text-sm font-medium">Projects built</span>
            <FolderKanban size={18} className="text-electric-text" />
          </div>
          <div className="font-display text-3xl font-bold text-ink tabular-nums">
            {dash.projectCount}
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Documented proof of skills
          </p>
        </div>

        <div className="rounded-lg border border-outline bg-surface p-5">
          <div className="flex items-center justify-between text-ink-secondary mb-3">
            <span className="text-sm font-medium">Learning paths</span>
            <BookOpen size={18} className="text-electric-text" />
          </div>
          <div className="font-display text-3xl font-bold text-ink tabular-nums">
            {dash.learningCount}
          </div>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {dash.avgLearningProgress}% average course progress
          </p>
        </div>

        <div className="rounded-lg border border-outline bg-surface p-5">
          <div className="flex items-center justify-between text-ink-secondary mb-3">
            <span className="text-sm font-medium">Opportunities</span>
            <Rocket size={18} className="text-electric-text" />
          </div>
          <div className="font-display text-3xl font-bold text-ink tabular-nums">
            {dash.opportunityCount}
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Saved internships, hackathons & cohorts
          </p>
        </div>
      </section>

      {/* Progress Breakdown & Next Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 rounded-lg border border-outline bg-surface p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-ink">
                Roadmap progress by area
              </h3>
              <p className="text-sm text-ink-secondary">
                Real-time distribution across your active CareerOS tasks.
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-electric-text tabular-nums">
              {completionPct}%
            </span>
          </div>

          <div className="flex-1 min-h-[220px]">
            {hasChartData ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={categoryData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <XAxis
                    dataKey="category"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(199, 154, 59, 0.14)" }}
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      border: "1px solid var(--chart-tooltip-border)",
                      borderRadius: "6px",
                      color: "var(--chart-tooltip-text)",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="Total" fill="var(--chart-bar-total)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Completed" fill="var(--chart-bar-done)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[220px] flex flex-col items-center justify-center text-center border border-dashed border-outline rounded-md p-6">
                <Target size={22} className="text-ink-muted mb-2" />
                <p className="text-sm font-medium text-ink">
                  No roadmap tasks recorded yet
                </p>
                <p className="text-xs text-ink-secondary mt-1 mb-3">
                  Add your first task to visualize your momentum by category.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onOpenModal({ resource: "tasks", title: "Add roadmap milestone" })
                  }
                  className="text-xs font-semibold text-electric-text hover:underline cursor-pointer"
                >
                  Add roadmap task
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-lg border border-outline bg-surface p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-ink">
                Next actions
              </h3>
              <p className="text-sm text-ink-secondary tabular-nums">
                {dash.taskCount > 0
                  ? `Daily progress · ${dash.completed}/${dash.taskCount} tasks (${completionPct}%)`
                  : "Your latest milestones ready for execution."}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onOpenModal({ resource: "tasks", title: "Add roadmap milestone" })
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-ink-secondary hover:text-ink whitespace-nowrap cursor-pointer"
              >
                <Plus size={13} />
                Add task
              </button>
              <button
                type="button"
                onClick={() => onNavigate("Roadmap")}
                className="inline-flex items-center gap-1 text-sm font-semibold text-electric-text hover:underline whitespace-nowrap cursor-pointer"
              >
                View rail
                <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {dash.tasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center border border-dashed border-outline rounded-md p-6">
              <CalendarDays size={22} className="text-ink-muted mb-2" />
              <p className="text-sm font-medium text-ink">
                Your action queue is empty
              </p>
              <p className="text-xs text-ink-secondary mt-1 mb-3">
                Create a step or generate a roadmap with AI.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("Roadmap")}
                className="px-3.5 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
              >
                Open Roadmap
              </button>
            </div>
          ) : (
            <div className="divide-y divide-divider">
              {dash.tasks.slice(0, 5).map((task) => {
                const isDone = task.status === "Completed";
                const ringRadius = 12;
                const ringCircumference = 2 * Math.PI * ringRadius;
                const ringOffset =
                  ringCircumference * (1 - Math.min(100, Math.max(0, completionPct)) / 100);

                return (
                  <div
                    key={task.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        aria-label={`Mark ${task.title} as ${
                          isDone ? "pending" : "completed"
                        } (${completionPct}% daily task completion)`}
                        title={`Overall daily task completion: ${completionPct}% (${dash.completed}/${dash.taskCount})`}
                        onClick={() =>
                          onToggleTask(task, isDone ? "Pending" : "Completed")
                        }
                        className="group/check relative h-10 w-10 -ml-2 rounded-full flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ocean cursor-pointer"
                      >
                        <svg
                          viewBox="0 0 28 28"
                          className="h-7 w-7 -rotate-90"
                          aria-hidden="true"
                        >
                          <circle
                            cx="14"
                            cy="14"
                            r={ringRadius}
                            fill="none"
                            stroke="var(--border-subtle)"
                            strokeOpacity="0.45"
                            strokeWidth="1.75"
                          />
                          {completionPct > 0 && (
                            <circle
                              cx="14"
                              cy="14"
                              r={ringRadius}
                              fill="none"
                              stroke="var(--color-accent-text)"
                              strokeWidth="1.75"
                              strokeLinecap="round"
                              strokeDasharray={ringCircumference}
                              strokeDashoffset={ringOffset}
                              className="transition-[stroke-dashoffset] duration-300 ease-out"
                            />
                          )}
                        </svg>
                        <span
                          className={`absolute h-3.5 w-3.5 rounded-[4px] border flex items-center justify-center transition-colors ${
                            isDone
                              ? "bg-ocean border-ocean text-ocean-contrast"
                              : "border-ink-muted/80 bg-surface group-hover/check:border-electric-text"
                          }`}
                        >
                          {isDone && <Check size={10} strokeWidth={2.75} />}
                        </span>
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            isDone
                              ? "line-through text-ink-muted"
                              : "text-ink"
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-ink-muted truncate tabular-nums">
                          {task.category}
                          {task.due_date ? ` · Due ${task.due_date}` : ""}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        isDone
                          ? "text-status-ok"
                          : task.status === "In Progress"
                          ? "text-status-warn"
                          : "text-ink-muted"
                      }`}
                    >
                      {task.status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 7-Day Task Completion Distribution */}
      <section className="rounded-lg border border-outline bg-surface p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-ink">
              Task completion · Last 7 days
            </h3>
            <p className="text-sm text-ink-secondary">
              Daily distribution of completed tasks across the past week.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
            <span className="font-mono font-semibold text-electric-text">
              {weeklyCompletedCount} completed
            </span>
            <span aria-hidden="true" className="text-ink-muted">
              ·
            </span>
            <span className="text-ink-muted">
              {todayCompletedCount} today
            </span>
          </div>
        </div>

        <div className="h-[210px] w-full">
          <ResponsiveContainer width="100%" height={210}>
            <BarChart
              data={last7DaysData}
              margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--border-divider)"
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
              />
              <YAxis
                allowDecimals={false}
                domain={[0, (dataMax: number) => Math.max(dataMax, 3)]}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
              />
              <Tooltip
                cursor={{ fill: "rgba(199, 154, 59, 0.14)" }}
                contentStyle={{
                  backgroundColor: "var(--chart-tooltip-bg)",
                  border: "1px solid var(--chart-tooltip-border)",
                  borderRadius: "6px",
                  color: "var(--chart-tooltip-text)",
                  fontSize: "12px",
                }}
                labelFormatter={(_label, payload) =>
                  payload?.[0]?.payload?.fullDate || String(_label)
                }
                formatter={(value) => [
                  `${value} ${Number(value) === 1 ? "task" : "tasks"}`,
                  "Completed",
                ]}
              />
              <Bar
                dataKey="Completed"
                fill="var(--chart-bar-done)"
                radius={[4, 4, 0, 0]}
                maxBarSize={44}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 8 Building Blocks Architecture Map */}
      <section className="space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">
            The eight connected building blocks
          </h3>
          <p className="text-sm text-ink-secondary">
            Navigate directly to any stage of your student journey.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {blocks.map((b) => {
            const Icon = b.icon;
            return (
              <button
                key={b.page}
                type="button"
                onClick={() => onNavigate(b.page)}
                className="group text-left rounded-lg border border-outline bg-surface p-5 hover:border-electric transition-colors flex flex-col justify-between gap-4 cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono text-xs font-semibold text-ink-muted tabular-nums">
                      {b.num}.
                    </span>
                    <Icon
                      size={18}
                      className="text-ink-muted group-hover:text-electric-text transition-colors"
                    />
                  </div>
                  <h4 className="font-display text-base font-semibold text-ink">
                    {b.page}
                  </h4>
                  <p className="text-xs font-semibold text-electric-text mt-0.5">
                    {b.question}
                  </p>
                  <p className="text-sm text-ink-secondary mt-2 leading-relaxed">
                    {b.summary}
                  </p>
                </div>
                <div className="pt-3 border-t border-divider flex items-center justify-between text-xs text-ink-muted tabular-nums">
                  <span>{b.stat}</span>
                  <ArrowRight
                    size={14}
                    className="group-hover:translate-x-0.5 transition-transform"
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
