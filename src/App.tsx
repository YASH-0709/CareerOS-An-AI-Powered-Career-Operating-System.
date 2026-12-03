import React, { useEffect, useState } from "react";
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
  Rocket,
  Sparkles,
  Sun,
  Target,
  UserRound,
  X,
} from "lucide-react";
import { clearAuthToken, request } from "./api";
import { googleSignOut } from "./firebase";
import { AgentView } from "./components/AgentView";
import { AuthScreen } from "./components/AuthScreen";
import { Career3DStudioView } from "./components/Career3DStudioView";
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

const MODULES: Array<{
  id: ModuleId;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  { id: "Overview", icon: LayoutDashboard },
  { id: "Discover", icon: Compass },
  { id: "Roadmap", icon: Target },
  { id: "Learn & Upskill", icon: GraduationCap },
  { id: "Build & Showcase", icon: FolderKanban },
  { id: "Opportunities", icon: Rocket },
  { id: "Professional Identity", icon: UserRound },
  { id: "Internships & Jobs", icon: BriefcaseBusiness },
  { id: "AI Career Agent", icon: Sparkles },
  { id: "AI Voice & Decision Lab", icon: AudioLines },
  { id: "3D Career Studio", icon: Box },
  { id: "Google Workspace", icon: Globe },
];

const SUBTITLES: Record<ModuleId, string> = {
  Overview: "Your unified command center across every stage of your career.",
  Discover: "Understand your strengths and explore promising career directions.",
  Roadmap: "Break your career goals into concrete, trackable milestones.",
  "Learn & Upskill": "Track coursework and skills that move you forward.",
  "Build & Showcase": "Document projects as tangible proof of what you can build.",
  Opportunities: "Organize hackathons, scholarships, fellowships, and events.",
  "Professional Identity": "Shape your headline, bio, skills, and resume evidence.",
  "Internships & Jobs": "Prepare applications, practice interviews, and track roles.",
  "AI Career Agent": "A career coach connected to your entire workspace.",
  "AI Voice & Decision Lab":
    "Real-time voice practice, live speech translation, audio transcription, and rubric evaluation.",
  "3D Career Studio":
    "Interactive 3D Career Observatory visualizing your projects, skill proficiencies, and milestones.",
  "Google Workspace": "Connect Google Meet, Contacts, Classroom, and Firebase Cloud Notes.",
};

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

  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [learning, setLearning] = useState<LearningItem[]>([]);
  const [learningHistory, setLearningHistory] = useState<LearningHistoryPoint[]>([]);
  const [dash, setDash] = useState<DashboardSummary>(EMPTY_DASH);
  const [loading, setLoading] = useState(false);

  const [modal, setModal] = useState<ModalState | null>(null);
  const [toast, setToast] = useState<string>("");

  const [agentMessages, setAgentMessages] = useState<ConversationMessage[]>([]);
  const [agentInput, setAgentInput] = useState("");
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentModel, setAgentModel] = useState<ChatModelId>("gemini-4-hydrogen");
  const [agentRolePreset, setAgentRolePreset] = useState<AgentRolePreset>("coach");
  const [agentCustomInstruction, setAgentCustomInstruction] = useState("");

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
    if (user) {
      loadWorkspace();
    }
  }, [user]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? "" : curr));
    }, 3000);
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
      notify(err instanceof Error ? err.message : "Failed to load workspace.");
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
    await request(`/${resource}/${id}`, { method: "DELETE" });
    await refreshDataOnly();
    notify("Item removed.");
  }

  async function handleToggleTask(task: Task, status: string) {
    await request(`/tasks/${task.id}`, {
      method: "PUT",
      body: JSON.stringify({ ...task, status }),
    });
    await refreshDataOnly();
  }

  async function handleUpdateLearningProgress(item: LearningItem, progress: number) {
    setLearning((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, progress } : x))
    );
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
  }

  async function handleUpdateProjectStatus(project: Project, status: string) {
    await request(`/projects/${project.id}`, {
      method: "PUT",
      body: JSON.stringify({ ...project, status }),
    });
    await refreshDataOnly();
  }

  async function handleUpdateOpportunityStatus(item: Opportunity, status: string) {
    await request(`/opportunities/${item.id}`, {
      method: "PUT",
      body: JSON.stringify({ ...item, status }),
    });
    await refreshDataOnly();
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
      }>("/agent", {
        method: "POST",
        body: JSON.stringify({
          message,
          model: agentModel,
          rolePreset: agentRolePreset,
          customInstruction: agentCustomInstruction,
        }),
      });
      setAgentMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          suggestedActions: res.suggestedActions,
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

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-surface border-r border-outline flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="p-5 space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-ocean text-ocean-contrast">
                <Layers size={17} />
              </span>
              CareerOS
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-md text-ink-secondary hover:text-ink"
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="space-y-1" aria-label="Workspace modules">
            {MODULES.map(({ id, icon: Icon }) => {
              const active = page === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPage(id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-electric-soft/85 text-electric-text"
                      : "text-ink-secondary hover:bg-surface-low hover:text-ink"
                  }`}
                >
                  <Icon size={17} className="shrink-0" />
                  <span className="truncate">{id}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-divider">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-md bg-electric-soft text-electric-text font-display font-bold text-xs flex items-center justify-center shrink-0">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink truncate">
                  {user.name}
                </p>
                <p className="text-[11px] text-ink-muted truncate">
                  {user.email}
                </p>
              </div>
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
        {/* Top Bar (Clean breadcrumb left, concise controls right) */}
        <header className="h-16 bg-canvas border-b border-outline px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-md text-ink-secondary hover:bg-surface-muted"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2 text-sm text-ink-secondary whitespace-nowrap truncate">
              <span>Workspace</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-ink truncate">
                {page}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
              onClick={() => setPage("AI Career Agent")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles size={14} />
              <span className="hidden sm:inline">Career Agent</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto space-y-6">
          {page !== "Roadmap" && (
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                {pageTitle}
              </h1>
              <p className="text-sm text-ink-secondary mt-1">
                {SUBTITLES[page]}
              </p>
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
            <>
              {page === "Overview" && (
                <OverviewView
                  dash={dash}
                  tasks={tasks}
                  learning={learning}
                  opportunities={opportunities}
                  profile={profile}
                  onNavigate={setPage}
                  onOpenModal={setModal}
                  onToggleTask={handleToggleTask}
                />
              )}

              {page === "Discover" && (
                <DiscoverView
                  profile={profile}
                  projects={projects}
                  learning={learning}
                  onNavigate={setPage}
                  onQuickAdd={handleQuickAdd}
                />
              )}

              {page === "Roadmap" && (
                <RoadmapView
                  tasks={tasks}
                  projects={projects}
                  profile={profile}
                  onNavigate={setPage}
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
                  onNavigate={setPage}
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
                  onNavigate={setPage}
                  onOpenModal={setModal}
                  onUpdateStatus={handleUpdateOpportunityStatus}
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
                  profile={profile}
                  dash={dash}
                  onModelChange={setAgentModel}
                  onRolePresetChange={setAgentRolePreset}
                  onCustomInstructionChange={setAgentCustomInstruction}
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
                  onNavigate={setPage}
                />
              )}

              {page === "Google Workspace" && (
                <WorkspaceView
                  onQuickAdd={handleQuickAdd}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {modal && (
        <ItemModal
          modal={modal}
          onClose={() => setModal(null)}
          onSave={handleSaveModalItem}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-auth-hero dark:bg-surface border border-outline/40 text-[#FAF8F5] text-sm font-medium shadow-lg"
        >
          <Check size={15} className="text-[#EBC969]" />
          {toast}
        </div>
      )}
    </div>
  );
}
