import React, { useState } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CheckCircle2,
  CircleDashed,
  Plus,
  Sparkles,
} from "lucide-react";
import { request, safeExternalUrl } from "../api";
import type { ModalState, ModuleId, Opportunity, Profile, Project, Task } from "../types";

interface JobsViewProps {
  items: Opportunity[];
  profile: Profile;
  projects: Project[];
  tasks: Task[];
  onNavigate: (page: ModuleId) => void;
  onOpenModal: (modal: ModalState) => void;
  onUpdateStatus: (item: Opportunity, status: string) => void;
}

interface InterviewQuestion {
  question: string;
  focusArea: string;
  coachingTip: string;
}

export function JobsView({
  items,
  profile,
  projects,
  tasks,
  onNavigate,
  onOpenModal,
  onUpdateStatus,
}: JobsViewProps) {
  const [rolePrompt, setRolePrompt] = useState("");
  const [prepBusy, setPrepBusy] = useState(false);
  const [prepError, setPrepError] = useState("");
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);

  const completedProjects = projects.filter((p) => p.status === "Completed").length;
  const completedTasks = tasks.filter((t) => t.status === "Completed").length;

  const readinessChecks = [
    {
      label: "Professional Identity ready",
      done: Boolean(profile.headline && profile.bio && profile.skills.length > 0),
      detail: profile.headline ? `${profile.skills.length} skills listed` : "Add headline, bio, and skills",
      actionPage: "Professional Identity" as ModuleId,
    },
    {
      label: "Portfolio proof documented",
      done: projects.length > 0,
      detail: `${completedProjects} completed · ${projects.length} total projects`,
      actionPage: "Build & Showcase" as ModuleId,
    },
    {
      label: "Roadmap execution underway",
      done: completedTasks > 0,
      detail: `${completedTasks} tasks completed`,
      actionPage: "Roadmap" as ModuleId,
    },
    {
      label: "Target roles tracked",
      done: items.length > 0,
      detail: `${items.length} internships or jobs saved`,
      actionPage: "Opportunities" as ModuleId,
    },
  ];

  async function generateInterviewPrep(e: React.FormEvent) {
    e.preventDefault();
    setPrepBusy(true);
    setPrepError("");
    try {
      const res = await request<{ questions: InterviewQuestion[] }>("/agent/assist", {
        method: "POST",
        body: JSON.stringify({
          mode: "interview",
          goal: rolePrompt.trim() || items[0]?.title || "Software Engineering Intern",
        }),
      });
      setQuestions(res.questions || []);
    } catch (err: unknown) {
      setPrepError(err instanceof Error ? err.message : "Could not generate interview questions.");
    } finally {
      setPrepBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-lg border border-outline bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">
            Prepare before you apply
          </h2>
          <p className="text-sm text-ink-secondary mt-1">
            Strong applications connect clear positioning, documented projects, and deliberate interview practice.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenModal({
              resource: "opportunities",
              title: "Add internship or job",
              defaults: { type: "Internship" },
            })
          }
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus size={16} />
          Add role
        </button>
      </div>

      {/* Connected Readiness Checklist */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {readinessChecks.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.actionPage)}
            className="text-left rounded-lg border border-outline bg-surface p-5 hover:border-electric transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between mb-2">
              {item.done ? (
                <CheckCircle2 size={18} className="text-status-ok" />
              ) : (
                <CircleDashed size={18} className="text-ink-muted" />
              )}
              <span
                className={`text-xs font-semibold ${
                  item.done
                    ? "text-status-ok"
                    : "text-ink-muted"
                }`}
              >
                {item.done ? "Ready" : "Needs attention"}
              </span>
            </div>
            <p className="font-display text-sm font-semibold text-ink">
              {item.label}
            </p>
            <p className="text-xs text-ink-muted mt-1 tabular-nums">
              {item.detail}
            </p>
          </button>
        ))}
      </section>

      {/* Saved Internships & Jobs */}
      <section className="rounded-lg border border-outline bg-surface overflow-hidden">
        <div className="p-5 border-b border-divider flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-ink">
              Saved internships & jobs
            </h3>
            <p className="text-xs text-ink-secondary">
              Track target roles, application stages, and upcoming deadlines.
            </p>
          </div>
          <span className="font-mono text-xs text-electric-text tabular-nums">
            {items.length} roles
          </span>
        </div>

        {items.length === 0 ? (
          <div className="p-10 text-center">
            <BriefcaseBusiness size={24} className="mx-auto text-ink-muted mb-2" />
            <p className="text-sm font-semibold text-ink">
              No internships or jobs tracked yet
            </p>
            <p className="text-xs text-ink-secondary mt-1 mb-4">
              Add a role to organize deadlines and generate tailored interview prep.
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenModal({
                  resource: "opportunities",
                  title: "Add internship or job",
                  defaults: { type: "Internship" },
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
            >
              <Plus size={14} /> Track first role
            </button>
          </div>
        ) : (
          <div className="divide-y divide-divider">
            {items.map((item) => {
              const validLink = safeExternalUrl(item.link);
              return (
                <div
                  key={item.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                      {item.organization || "Company"} · {item.type}
                      {item.deadline ? ` · Due ${item.deadline}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Status for ${item.title}`}
                      value={item.status}
                      onChange={(e) => onUpdateStatus(item, e.target.value)}
                      className="text-xs font-medium px-2.5 py-1.5 rounded-md bg-canvas border border-outline text-ink cursor-pointer"
                    >
                      <option value="Saved">Saved</option>
                      <option value="Interested">Interested</option>
                      <option value="Applied">Applied</option>
                      <option value="Shortlisted">Shortlisted</option>
                      <option value="Rejected">Rejected</option>
                      <option value="Completed">Completed</option>
                    </select>
                    {validLink && (
                      <a
                        href={validLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-md text-ink-muted hover:text-electric-text"
                      >
                        <ArrowUpRight size={15} />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* AI Interview Prep */}
      <section className="rounded-lg border border-outline bg-surface p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-ink">
            AI interview preparation
          </h3>
          <p className="text-sm text-ink-secondary">
            Practice realistic technical and behavioral questions tailored to your actual projects and target role.
          </p>
        </div>

        <form onSubmit={generateInterviewPrep} className="flex flex-col sm:flex-row gap-3">
          <input
            value={rolePrompt}
            onChange={(e) => setRolePrompt(e.target.value)}
            placeholder={
              items[0]?.title
                ? `e.g. ${items[0].title} at ${items[0].organization || "target company"}`
                : "e.g. Software Engineering Intern"
            }
            className="flex-1 px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
          <button
            type="submit"
            disabled={prepBusy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles size={15} />
            {prepBusy ? "Preparing questions..." : "Generate practice questions"}
          </button>
        </form>

        {prepError && <p className="text-sm text-status-danger">{prepError}</p>}

        {questions.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {questions.map((q, idx) => (
              <div
                key={idx}
                className="rounded-md border border-outline bg-surface-low p-4 space-y-2"
              >
                <p className="text-xs font-semibold text-electric-text">
                  {q.focusArea}
                </p>
                <p className="text-sm font-semibold text-ink leading-snug">
                  {q.question}
                </p>
                <p className="text-xs text-ink-secondary leading-relaxed pt-1 border-t border-divider">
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
