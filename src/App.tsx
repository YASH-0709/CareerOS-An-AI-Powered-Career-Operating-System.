import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Box,
  BriefcaseBusiness,
  Check,
  Compass,
  FolderKanban,
  Globe,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Search,
  Sparkles,
  Sun,
  Target,
  UserRound,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { clearAuthToken, request } from "./api";
import { googleSignOut } from "./firebase";
import { AgentView } from "./components/AgentView";
import { AuthScreen } from "./components/AuthScreen";
import { Career3DStudioView } from "./components/Career3DStudioView";
import {
  CommandPalette,
  type CommandPaletteModuleItem,
} from "./components/CommandPalette";
import { DiscoverView } from "./components/DiscoverView";
import { IdentityView } from "./components/IdentityView";
import { ItemModal } from "./components/ItemModal";
import { JobsView } from "./components/JobsView";
import { LearningView } from "./components/LearningView";
import { OpportunitiesView } from "./components/OpportunitiesView";
import { OverviewView } from "./components/OverviewView";
import { ProjectsView } from "./components/ProjectsView";
import { RoadmapView } from "./components/RoadmapView";
import { VoiceDecisionLabView } from "./components/VoiceDecisionLabView";
import { WorkspaceView } from "./components/WorkspaceView";
import type {
  AgentRolePreset,
  ChatModelId,
  ConversationMessage,
  DashboardSummary,
  GroundedSource,
  LearningHistoryPoint,
  LearningItem,
  ModalState,
  ModuleId,
  Opportunity,
  Profile,
  Project,
  ResourceType,
  SuggestedAction,
  Task,
  User,
} from "./types";

const MODULE_GROUPS: Array<{
  label: string;
  items: CommandPaletteModuleItem[];
}> = [
  {
    label: "Core Planning",
    items: [
      {
        id: "Overview",
        group: "Core Planning",
        subtitle: "Your unified command center across every stage of your career.",
        icon: LayoutDashboard,
      },
      {
        id: "Discover",
        group: "Core Planning",
        subtitle: "Understand your strengths, model timelines, and explore career directions.",
        icon: Compass,
      },
      {
        id: "Roadmap",
        group: "Core Planning",
        subtitle: "Break your career goals into concrete, trackable milestones.",
        icon: Target,
      },
      {
        id: "Learn & Upskill",
        group: "Core Planning",
        subtitle: "Track coursework and skills that move you forward.",
        icon: GraduationCap,
      },
    ],
  },
  {
    label: "Proof & Applications",
    items: [
      {
        id: "Build & Showcase",
        group: "Proof & Applications",
        subtitle: "Document projects as tangible proof of what you can build.",
        icon: FolderKanban,
      },
      {
        id: "Opportunities",
        group: "Proof & Applications",
        subtitle: "Organize hackathons, scholarships, fellowships, and events.",
        icon: Rocket,
      },
      {
        id: "Professional Identity",
        group: "Proof & Applications",
        subtitle: "Shape your headline, bio, skills, evidence, and Career PDF.",
        icon: UserRound,
      },
      {
        id: "Internships & Jobs",
        group: "Proof & Applications",
        subtitle: "Prepare applications, practice interviews, and track roles.",
        icon: BriefcaseBusiness,
      },
    ],
  },
  {
    label: "AI & Spatial Labs",
    items: [
      {
        id: "AI Career Agent",
        group: "AI & Spatial Labs",
        subtitle: "A career coach connected to your entire workspace.",
        icon: Sparkles,
      },
      {
        id: "AI Voice & Decision Lab",
        group: "AI & Spatial Labs",
        subtitle:
          "Real-time voice practice, live speech translation, audio transcription, and rubric evaluation.",
        icon: AudioLines,
      },
      {
        id: "3D Career Studio",
        group: "AI & Spatial Labs",
        subtitle:
          "Interactive 3D Career Observatory visualizing your projects, skill proficiencies, and milestones.",
        icon: Box,
      },
    ],
  },
  {
    label: "Connected Apps",
    items: [
      {
        id: "Google Workspace",
        group: "Connected Apps",
        subtitle:
          "Connect Gmail, Google Chat, Forms, Meet, Contacts, Classroom, Drive, and Cloud Notes.",
        icon: Globe,
      },
    ],
  },
];

const ALL_MODULES = MODULE_GROUPS.flatMap((g) => g.items);

const SUBTITLES = Object.fromEntries(
  ALL_MODULES.map((m) => [m.id, m.subtitle])
) as Record<ModuleId, string>;

const EMPTY_PROFILE: Profile = {
  headline: "",
  degree: "",
  institution: "",
  skills: [],
  skillProficiencies: {},
  skillEvidence: {},
  interests: [],
  bio: "",
  location: "",
};

const EMPTY_DASH: DashboardSummary = {
  taskCount: 0,
  completed: 0,
  projectCount: 0,
  opportunityCount: 0,
  learningCount: 0,
  avgLearningProgress: 0,
  tasks: [],
  projects: [],
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState<ModuleId>("Overview");
  const [dark, setDark] = useState<boolean>(() => {
    return localStorage.getItem("careeros_theme") === "dark";
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem("careeros_sidebar_collapsed") === "true";
  });
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [learning, setLearning] = useState<LearningItem[]>([]);
  const [learningHistory, setLearningHistory] = useState<LearningHistoryPoint[]>([]);
  const [dash, setDash] = useState<DashboardSummary>(EMPTY_DASH);
  const [loading, setLoading] = useState(false);

  const [modal, setModal] = useState<ModalState | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "error" } | null>(
    null
  );

  const [agentMessages, setAgentMessages] = useState<ConversationMessage[]>([]);
  const [agentInput, setAgentInput] = useState("");
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentModel, setAgentModel] = useState<ChatModelId>("gemini-4-hydrogen");
  const [agentRolePreset, setAgentRolePreset] = useState<AgentRolePreset>("coach");
  const [agentCustomInstruction, setAgentCustomInstruction] = useState("");
  const [agentUseSearch, setAgentUseSearch] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("careeros_theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    localStorage.setItem("careeros_sidebar_collapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!user) return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user]);

  useEffect(() => {
    if (user) {
      loadWorkspace();
    }
  }, [user]);

  function navigateTo(nextPage: ModuleId) {
    setPage(nextPage);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }

  function notify(text: string, tone: "ok" | "error" = "ok") {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }

  async function loadWorkspace() {
    setLoading(true);
    try {
      const [me, d, t, p, o, l, lh, conv] = await Promise.all([
        request<{ user: User; profile: Profile }>("/me"),
        request<DashboardSummary>("/dashboard"),
        request<Task[]>("/tasks"),
        request<Project[]>("/projects"),
        request<Opportunity[]>("/opportunities"),
        request<LearningItem[]>("/learning"),
        request<LearningHistoryPoint[]>("/learning/history"),
        request<ConversationMessage[]>("/conversations"),
      ]);
      setProfile(me.profile);
      setDash(d);
      setTasks(t);
      setProjects(p);
      setOpportunities(o);
      setLearning(l);
      setLearningHistory(lh);
      setAgentMessages(conv);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : "Failed to load workspace.", "error");
    } finally {
      setLoading(false);
    }
  }

  async function refreshDataOnly() {
    const [d, t, p, o, l, lh] = await Promise.all([
      request<DashboardSummary>("/dashboard"),
      request<Task[]>("/tasks"),
      request<Project[]>("/projects"),
      request<Opportunity[]>("/opportunities"),
      request<LearningItem[]>("/learning"),
      request<LearningHistoryPoint[]>("/learning/history"),
    ]);
    setDash(d);
    setTasks(t);
    setProjects(p);
    setOpportunities(o);
    setLearning(l);
    setLearningHistory(lh);
  }

  function handleLogout() {
    clearAuthToken();
    void googleSignOut().catch(() => {});
    setUser(null);
    setProfile(EMPTY_PROFILE);
    setDash(EMPTY_DASH);
    setTasks([]);
    setProjects([]);
    setOpportunities([]);
    setLearning([]);
    setLearningHistory([]);
    setAgentMessages([]);
    setPage("Overview");
  }

  async function handleSaveModalItem(
    resource: ResourceType,
    payload: Record<string, string | number>,
    editId?: number
  ) {
    if (editId) {
      await request(`/${resource}/${editId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      notify("Updated successfully.");
    } else {
      await request(`/${resource}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      notify("Saved to your workspace.");
    }
    setModal(null);
    await refreshDataOnly();
  }

  async function handleQuickAdd(
    resource: ResourceType,
    payload: Record<string, unknown>
  ) {
    await request(`/${resource}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refreshDataOnly();
    notify("Added to your workspace.");
  }

  async function handleDeleteItem(resource: ResourceType, id: number) {
    try {
      await request(`/${resource}/${id}`, { method: "DELETE" });
      await refreshDataOnly();
      notify("Item removed.");
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : "Could not remove item.", "error");
    }
  }

  async function handleToggleTask(task: Task, status: string) {
    const prevTasks = tasks;
    const prevDash = dash;
    const nextTasks = tasks.map((t) => (t.id === task.id ? { ...t, status } : t));
    const completedCount = nextTasks.filter((t) => t.status === "Completed").length;
    setTasks(nextTasks);
    setDash((d) => ({
      ...d,
      completed: completedCount,
      tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, status } : t)),
    }));
    try {
      await request(`/tasks/${task.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...task, status }),
      });
      await refreshDataOnly();
    } catch (err: unknown) {
      setTasks(prevTasks);
      setDash(prevDash);
      notify(err instanceof Error ? err.message : "Could not update task.", "error");
    }
  }

  async function handleUpdateLearningProgress(item: LearningItem, progress: number) {
    const prevLearning = learning;
    setLearning((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, progress } : x))
    );
    try {
      await request(`/learning/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...item, progress }),
      });
      const [d, lh] = await Promise.all([
        request<DashboardSummary>("/dashboard"),
        request<LearningHistoryPoint[]>("/learning/history"),
      ]);
      setDash(d);
      setLearningHistory(lh);
    } catch (err: unknown) {
      setLearning(prevLearning);
      notify(err instanceof Error ? err.message : "Could not update progress.", "error");
    }
  }

  async function handleUpdateProjectStatus(project: Project, status: string) {
    const prevProjects = projects;
    setProjects((prev) =>
      prev.map((p) => (p.id === project.id ? { ...p, status } : p))
    );
    try {
      await request(`/projects/${project.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...project, status }),
      });
      await refreshDataOnly();
    } catch (err: unknown) {
      setProjects(prevProjects);
      notify(err instanceof Error ? err.message : "Could not update project.", "error");
    }
  }

  async function handleUpdateOpportunityStatus(item: Opportunity, status: string) {
    const prevOpportunities = opportunities;
    setOpportunities((prev) =>
      prev.map((o) => (o.id === item.id ? { ...o, status } : o))
    );
    try {
      await request(`/opportunities/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...item, status }),
      });
      await refreshDataOnly();
    } catch (err: unknown) {
      setOpportunities(prevOpportunities);
      notify(
        err instanceof Error ? err.message : "Could not update opportunity.",
        "error"
      );
    }
  }

  async function handleSaveProfile(next: Profile) {
    const updated = await request<Profile>("/profile", {
      method: "PUT",
      body: JSON.stringify(next),
    });
    setProfile(updated);
    const lh = await request<LearningHistoryPoint[]>("/learning/history");
    setLearningHistory(lh);
    notify("Profile saved.");
  }

  async function handleSendAgent(e: React.FormEvent) {
    e.preventDefault();
    const message = agentInput.trim();
    if (!message || agentBusy) return;
    setAgentInput("");
    setAgentMessages((prev) => [...prev, { role: "user", content: message }]);
    setAgentBusy(true);
    try {
      const res = await request<{
        answer: string;
        suggestedActions?: SuggestedAction[];
        sources?: GroundedSource[];
      }>("/agent", {
        method: "POST",
        body: JSON.stringify({
          message,
          model: agentModel,
          rolePreset: agentRolePreset,
          customInstruction: agentCustomInstruction,
          useSearch: agentUseSearch,
        }),
      });
      setAgentMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          suggestedActions: res.suggestedActions,
          sources: res.sources,
        },
      ]);
    } catch (err: unknown) {
      setAgentMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            err instanceof Error
              ? err.message
              : "Could not reach the AI Career Agent.",
        },
      ]);
    } finally {
      setAgentBusy(false);
    }
  }

  async function handleClearAgentHistory() {
    await request("/conversations", { method: "DELETE" });
    setAgentMessages([]);
    notify("Conversation cleared.");
  }

  const moduleCounts = useMemo<Partial<Record<ModuleId, number>>>(() => {
    const pendingTasks = tasks.filter((t) => t.status !== "Completed").length;
    const jobsCount = opportunities.filter(
      (o) => o.type === "Internship" || o.type === "Job"
    ).length;
    return {
      Roadmap: pendingTasks,
      "Learn & Upskill": learning.length,
      "Build & Showcase": projects.length,
      Opportunities: opportunities.length,
      "Internships & Jobs": jobsCount,
    };
  }, [tasks, learning, projects, opportunities]);

  if (!user) {
    return (
      <AuthScreen
        onAuth={(u) => setUser(u)}
        dark={dark}
        onToggleTheme={() => setDark((d) => !d)}
      />
    );
  }

  const greetingHour = new Date().getHours();
  const greetingPrefix =
    greetingHour < 12
      ? "Good morning"
      : greetingHour < 17
      ? "Good afternoon"
      : "Good evening";
  const pageTitle =
    page === "Overview"
      ? `${greetingPrefix}, ${user.name.split(" ")[0]}`
      : page;
  const activeGroupLabel =
    ALL_MODULES.find((m) => m.id === page)?.group || "Workspace";

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 bg-surface border-r border-divider flex flex-col justify-between transition-[transform,width] duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          sidebarCollapsed ? "lg:w-[68px]" : "lg:w-60"
        } w-60 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="p-3.5 space-y-5 overflow-y-auto careeros-scroll flex-1">
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => navigateTo("Overview")}
              className="flex items-center gap-2.5 font-display text-[17px] font-bold tracking-tight text-ink whitespace-nowrap cursor-pointer"
              title="CareerOS Overview"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-ocean text-ocean-contrast shrink-0">
                <Layers size={15} />
              </span>
              {!sidebarCollapsed && <span>CareerOS</span>}
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-md text-ink-secondary hover:text-ink"
              aria-label="Close menu"
            >
              <X size={17} />
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer"
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen size={15} />
              ) : (
                <PanelLeftClose size={15} />
              )}
            </button>
          </div>

          <nav className="space-y-4" aria-label="Workspace modules">
            {MODULE_GROUPS.map((group) => (
              <div key={group.label} className="space-y-0.5">
                {!sidebarCollapsed && (
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    {group.label}
                  </p>
                )}
                {group.items.map(({ id, icon: Icon }) => {
                  const active = page === id;
                  const count = moduleCounts[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      title={sidebarCollapsed ? id : undefined}
                      onClick={() => navigateTo(id)}
                      className={`relative w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[13px] transition-colors whitespace-nowrap cursor-pointer ${
                        sidebarCollapsed ? "justify-center" : ""
                      } ${
                        active
                          ? "bg-surface-low text-ink font-semibold"
                          : "text-ink-secondary font-medium hover:bg-surface-low/60 hover:text-ink"
                      }`}
                    >
                      {active && !sidebarCollapsed && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-ocean"
                        />
                      )}
                      <span
                        className={`flex items-center gap-2.5 min-w-0 ${
                          sidebarCollapsed ? "justify-center" : ""
                        }`}
                      >
                        <Icon
                          size={15}
                          className={`shrink-0 ${active ? "text-electric-text" : "text-ink-muted"}`}
                        />
                        {!sidebarCollapsed && <span className="truncate">{id}</span>}
                      </span>
                      {!sidebarCollapsed &&
                        typeof count === "number" &&
                        count > 0 && (
                          <span className="font-mono text-[10px] text-ink-muted tabular-nums shrink-0">
                            {count}
                          </span>
                        )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="p-3.5 border-t border-divider">
          <div
            className={`flex items-center gap-2.5 ${
              sidebarCollapsed ? "justify-center flex-col" : "justify-between"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                title={user.name}
                className="h-8 w-8 rounded-md bg-electric-soft text-electric-text font-display font-bold text-xs flex items-center justify-center shrink-0"
              >
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink truncate">
                    {user.name}
                  </p>
                  <p className="text-[11px] text-ink-muted truncate">
                    {user.email}
                  </p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low shrink-0 cursor-pointer"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-canvas/75 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean 3-Zone Top Bar */}
        <header className="h-14 bg-canvas/95 backdrop-blur-sm border-b border-divider px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-md text-ink-secondary hover:bg-surface-muted"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-ink-secondary whitespace-nowrap truncate">
              <span className="hidden sm:inline">{activeGroupLabel}</span>
              <span aria-hidden="true" className="hidden sm:inline">
                /
              </span>
              <span className="font-semibold text-ink truncate">{page}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Quick jump & search (Ctrl+K / Cmd+K)"
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-outline bg-surface text-xs text-ink-secondary hover:text-ink hover:bg-surface-low transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search size={14} />
              <span className="hidden md:inline">Quick jump</span>
              <span className="hidden lg:inline font-mono text-[10px] text-ink-muted">
                ⌘K
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              title={dark ? "Switch to light theme" : "Switch to dark theme"}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-outline bg-surface text-ink-secondary hover:bg-surface-muted transition-colors cursor-pointer"
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button
              type="button"
              onClick={() => navigateTo("AI Career Agent")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles size={14} />
              <span className="hidden sm:inline">Career Agent</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto space-y-6">
          {page !== "Roadmap" && (
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  {pageTitle}
                </h1>
                <p className="text-sm text-ink-secondary mt-1">
                  {SUBTITLES[page]}
                </p>
              </div>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-36 rounded-lg bg-surface-muted animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-28 rounded-lg bg-surface-muted animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={page}
                initial={
                  prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }
                }
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {page === "Overview" && (
                  <OverviewView
                    dash={dash}
                    tasks={tasks}
                    learning={learning}
                    opportunities={opportunities}
                    profile={profile}
                    onNavigate={navigateTo}
                    onOpenModal={setModal}
                    onToggleTask={handleToggleTask}
                  />
                )}

                {page === "Discover" && (
                  <DiscoverView
                    profile={profile}
                    projects={projects}
                    learning={learning}
                    onNavigate={navigateTo}
                    onQuickAdd={handleQuickAdd}
                  />
                )}

                {page === "Roadmap" && (
                  <RoadmapView
                    tasks={tasks}
                    projects={projects}
                    profile={profile}
                    onNavigate={navigateTo}
                    onOpenModal={setModal}
                    onToggleTask={handleToggleTask}
                    onDeleteTask={(id) => handleDeleteItem("tasks", id)}
                    onQuickAdd={handleQuickAdd}
                  />
                )}

                {page === "Learn & Upskill" && (
                  <LearningView
                    items={learning}
                    onOpenModal={setModal}
                    onUpdateProgress={handleUpdateLearningProgress}
                    onDeleteItem={(id) => handleDeleteItem("learning", id)}
                  />
                )}

                {page === "Build & Showcase" && (
                  <ProjectsView
                    projects={projects}
                    onOpenModal={setModal}
                    onUpdateProjectStatus={handleUpdateProjectStatus}
                    onDeleteProject={(id) => handleDeleteItem("projects", id)}
                  />
                )}

                {page === "Opportunities" && (
                  <OpportunitiesView
                    items={opportunities}
                    onOpenModal={setModal}
                    onUpdateStatus={handleUpdateOpportunityStatus}
                    onDeleteItem={(id) => handleDeleteItem("opportunities", id)}
                    onQuickAdd={handleQuickAdd}
                  />
                )}

                {page === "Professional Identity" && (
                  <IdentityView
                    user={user}
                    profile={profile}
                    projects={projects}
                    learning={learning}
                    learningHistory={learningHistory}
                    onSaveProfile={handleSaveProfile}
                    onNavigate={navigateTo}
                  />
                )}

                {page === "Internships & Jobs" && (
                  <JobsView
                    items={opportunities.filter(
                      (x) => x.type === "Internship" || x.type === "Job"
                    )}
                    profile={profile}
                    projects={projects}
                    tasks={tasks}
                    onNavigate={navigateTo}
                    onOpenModal={setModal}
                    onUpdateStatus={handleUpdateOpportunityStatus}
                    onDeleteItem={(id) => handleDeleteItem("opportunities", id)}
                    onQuickAdd={handleQuickAdd}
                  />
                )}

                {page === "AI Career Agent" && (
                  <AgentView
                    messages={agentMessages}
                    input={agentInput}
                    busy={agentBusy}
                    model={agentModel}
                    rolePreset={agentRolePreset}
                    customInstruction={agentCustomInstruction}
                    useSearch={agentUseSearch}
                    profile={profile}
                    dash={dash}
                    onModelChange={setAgentModel}
                    onRolePresetChange={setAgentRolePreset}
                    onCustomInstructionChange={setAgentCustomInstruction}
                    onUseSearchChange={setAgentUseSearch}
                    onInputChange={setAgentInput}
                    onSend={handleSendAgent}
                    onClearHistory={handleClearAgentHistory}
                    onQuickAdd={handleQuickAdd}
                  />
                )}

                {page === "AI Voice & Decision Lab" && (
                  <VoiceDecisionLabView
                    projects={projects}
                    opportunities={opportunities}
                    onQuickAdd={handleQuickAdd}
                    onNotify={notify}
                  />
                )}

                {page === "3D Career Studio" && (
                  <Career3DStudioView
                    profile={profile}
                    projects={projects}
                    tasks={tasks}
                    onNavigate={navigateTo}
                  />
                )}

                {page === "Google Workspace" && (
                  <WorkspaceView
                    onQuickAdd={handleQuickAdd}
                    onNotify={notify}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        modules={ALL_MODULES}
        currentModule={page}
        tasks={tasks}
        projects={projects}
        learning={learning}
        opportunities={opportunities}
        dark={dark}
        onSelectModule={navigateTo}
        onOpenModal={setModal}
        onToggleTheme={() => setDark((d) => !d)}
      />

      {modal && (
        <ItemModal
          modal={modal}
          onClose={() => setModal(null)}
          onSave={handleSaveModalItem}
        />
      )}

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.text}
            role="status"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-auth-hero dark:bg-surface border border-outline/40 text-[#FAF8F5] text-sm font-medium shadow-lg"
          >
            <Check
              size={15}
              className={
                toast.tone === "error" ? "text-status-danger" : "text-[#EBC969]"
              }
            />
            <span>{toast.text}</span>
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => setToast(null)}
              className="ml-1 text-white/60 hover:text-white cursor-pointer"
            >
              <X size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
