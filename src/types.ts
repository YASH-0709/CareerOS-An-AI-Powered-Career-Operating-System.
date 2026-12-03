export type ModuleId =
  | "Overview"
  | "Discover"
  | "Roadmap"
  | "Learn & Upskill"
  | "Build & Showcase"
  | "Opportunities"
  | "Professional Identity"
  | "Internships & Jobs"
  | "AI Career Agent"
  | "Google Workspace";

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Profile {
  headline: string;
  degree: string;
  institution: string;
  skills: string[];
  interests: string[];
  bio: string;
  location: string;
}

export interface Task {
  id: number;
  title: string;
  category: string;
  due_date: string;
  status: "Pending" | "In Progress" | "Completed" | string;
  created_at?: string;
  completed_at?: string;
}

export interface Project {
  id: number;
  title: string;
  description: string;
  tech_stack: string;
  link: string;
  status: "Planned" | "In Progress" | "Completed" | string;
  created_at?: string;
}

export interface Opportunity {
  id: number;
  title: string;
  organization: string;
  type: string;
  deadline: string;
  link: string;
  status: string;
}

export interface LearningItem {
  id: number;
  title: string;
  provider: string;
  progress: number;
  url: string;
}

export interface DashboardSummary {
  taskCount: number;
  completed: number;
  projectCount: number;
  opportunityCount: number;
  learningCount: number;
  avgLearningProgress: number;
  tasks: Task[];
  projects: Project[];
}

export interface SuggestedAction {
  resource: "tasks" | "learning" | "projects" | "opportunities";
  label: string;
  title: string;
  detail?: string;
}

export interface ConversationMessage {
  id?: number;
  role: "user" | "assistant";
  content: string;
  suggestedActions?: SuggestedAction[];
}

export type ResourceType = "tasks" | "learning" | "projects" | "opportunities";

export interface ModalState {
  resource: ResourceType;
  title: string;
  editId?: number;
  defaults?: Record<string, string | number>;
}
