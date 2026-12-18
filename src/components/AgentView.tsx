import React, { useRef, useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Globe,
  Plus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import { safeExternalUrl } from "../api";
import type {
  AgentRolePreset,
  ChatModelId,
  ConversationMessage,
  DashboardSummary,
  Profile,
  ResourceType,
  SuggestedAction,
} from "../types";

interface AgentViewProps {
  messages: ConversationMessage[];
  input: string;
  busy: boolean;
  model: ChatModelId;
  rolePreset: AgentRolePreset;
  customInstruction: string;
  useSearch: boolean;
  profile: Profile;
  dash: DashboardSummary;
  onModelChange: (model: ChatModelId) => void;
  onRolePresetChange: (role: AgentRolePreset) => void;
  onCustomInstructionChange: (text: string) => void;
  onUseSearchChange: (useSearch: boolean) => void;
  onInputChange: (val: string) => void;
  onSend: (e: React.FormEvent) => void;
  onClearHistory: () => void;
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
}

const STARTER_PROMPTS = [
  "Connect my current skills and projects into a 90-day internship plan.",
  "Which career direction fits my profile best and what skill should I learn next?",
  "Suggest a portfolio project that strengthens my weak spots.",
  "How should I frame my existing projects for a technical interview?",
];

const MODEL_OPTIONS: Array<{ id: ChatModelId; label: string; detail: string }> = [
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    detail: "Balanced depth & web grounding",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash Lite",
    detail: "Low-latency fast replies",
  },
];

const ROLE_OPTIONS: Array<{ id: AgentRolePreset; label: string }> = [
  { id: "coach", label: "Career Coach" },
  { id: "interviewer", label: "Technical Interviewer" },
  { id: "reviewer", label: "Resume & Portfolio Reviewer" },
  { id: "strategist", label: "Skill Strategist" },
  { id: "custom", label: "Custom System Role" },
];

export function AgentView({
  messages,
  input,
  busy,
  model,
  rolePreset,
  customInstruction,
  useSearch,
  profile,
  dash,
  onModelChange,
  onRolePresetChange,
  onCustomInstructionChange,
  onUseSearchChange,
  onInputChange,
  onSend,
  onClearHistory,
  onQuickAdd,
}: AgentViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [appliedActions, setAppliedActions] = useState<Record<string, boolean>>({});
  const [showRoleDrawer, setShowRoleDrawer] = useState(false);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy]);

  async function applySuggestedAction(action: SuggestedAction, key: string) {
    if (action.resource === "tasks") {
      await onQuickAdd("tasks", {
        title: action.title,
        category: "Roadmap",
        status: "Pending",
        due_date: "",
      });
    } else if (action.resource === "learning") {
      await onQuickAdd("learning", {
        title: action.title,
        provider: action.detail || "Recommended by CareerOS AI",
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
    } else if (action.resource === "opportunities") {
      await onQuickAdd("opportunities", {
        title: action.title,
        organization: action.detail || "",
        type: "Program",
        status: "Saved",
        deadline: "",
        link: "",
      });
    }
    setAppliedActions((prev) => ({ ...prev, [key]: true }));
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Conversation Surface */}
      <div className="lg:col-span-8 rounded-lg border border-outline bg-surface flex flex-col h-[700px]">
        <div className="px-5 py-4 border-b border-divider space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-md bg-ocean text-ocean-contrast flex items-center justify-center shrink-0">
                <Sparkles size={18} />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-ink">
                  CareerOS AI Agent
                </h2>
                <p className="text-xs text-ink-muted">
                  Multi-turn chat connected to your profile, roadmap, projects, and courses
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onUseSearchChange(!useSearch)}
                title="Ground responses with live Google Search results"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  useSearch
                    ? "border-ocean bg-electric-soft text-electric-text"
                    : "border-outline bg-surface-low text-ink-secondary hover:text-ink"
                }`}
              >
                <Globe size={13} />
                <span>{useSearch ? "Web Search On" : "Search Web"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowRoleDrawer((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  showRoleDrawer || rolePreset === "custom"
                    ? "border-ocean bg-electric-soft text-electric-text"
                    : "border-outline bg-surface-low text-ink-secondary hover:text-ink"
                }`}
              >
                <SlidersHorizontal size={13} />
                <span>Role &amp; Model</span>
              </button>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md text-ink-muted hover:text-status-danger hover:bg-surface-low transition-colors cursor-pointer"
                >
                  <Trash2 size={13} />
                  Clear
                </button>
              )}
            </div>
          </div>

          {showRoleDrawer && (
            <div className="rounded-md border border-outline bg-surface-low p-3.5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    Gemini Model
                  </label>
                  <select
                    value={model}
                    onChange={(e) => onModelChange(e.target.value as ChatModelId)}
                    className="w-full px-3 py-1.5 text-xs rounded-md border border-outline bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                  >
                    {MODEL_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label} — {opt.detail}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    System Role Preset
                  </label>
                  <select
                    value={rolePreset}
                    onChange={(e) => onRolePresetChange(e.target.value as AgentRolePreset)}
                    className="w-full px-3 py-1.5 text-xs rounded-md border border-outline bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {rolePreset === "custom" && (
                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    Custom System Instruction
                  </label>
                  <textarea
                    rows={2}
                    value={customInstruction}
                    onChange={(e) => onCustomInstructionChange(e.target.value)}
                    placeholder="Define how the assistant should coach or evaluate you (e.g., Act as a staff backend engineer reviewing my database projects)..."
                    className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-ocean resize-none"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
              <div className="h-12 w-12 rounded-lg bg-electric-soft text-electric-text flex items-center justify-center mb-4">
                <Sparkles size={22} />
              </div>
              <h3 className="font-display text-xl font-bold text-ink">
                Plan your next move with full context
              </h3>
              <p className="text-sm text-ink-secondary mt-2 mb-6 leading-relaxed">
                Ask anything about your career direction, skill gaps, project ideas, or upcoming applications. Switch roles or models anytime above.
              </p>
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onInputChange(prompt)}
                    className="p-3.5 rounded-md border border-outline bg-surface-low hover:border-electric text-xs text-ink flex items-start justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span>{prompt}</span>
                    <ArrowRight size={14} className="shrink-0 mt-0.5 text-ink-muted" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={msg.id || idx}
                className={`flex items-start gap-3 ${
                  msg.role === "user" ? "flex-row-reverse" : ""
                }`}
              >
                <div
                  className={`h-8 w-8 rounded-md flex items-center justify-center shrink-0 ${
                    msg.role === "assistant"
                      ? "bg-ocean text-ocean-contrast"
                      : "bg-surface-muted text-ink"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    <Sparkles size={14} />
                  ) : (
                    <UserRound size={14} />
                  )}
                </div>

                <div
                  className={`max-w-[82%] space-y-2.5 ${
                    msg.role === "user" ? "items-end text-right" : ""
                  }`}
                >
                  <div
                    className={`rounded-lg px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === "user"
                        ? "bg-ocean text-ocean-contrast text-left"
                        : "bg-surface-low border border-outline text-ink"
                    }`}
                  >
                    {msg.content}
                  </div>

                  {msg.role === "assistant" &&
                    msg.sources &&
                    msg.sources.length > 0 && (
                      <div className="rounded-md border border-outline bg-surface px-3 py-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-ink-secondary flex items-center gap-1.5">
                          <Globe size={12} className="text-electric-text" />
                          Verified web sources
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.sources.map((src, sIdx) => {
                            const validUrl = safeExternalUrl(src.url);
                            if (!validUrl) return null;
                            let host = validUrl;
                            try {
                              host = new URL(validUrl).hostname.replace(/^www\./, "");
                            } catch {
                              // Keep raw URL fallback
                            }
                            return (
                              <a
                                key={`${idx}-src-${sIdx}`}
                                href={validUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-outline bg-surface-low text-ink hover:border-electric hover:text-electric-text transition-colors"
                              >
                                <span className="truncate max-w-[200px]">
                                  {src.title || host}
                                </span>
                                <ArrowUpRight size={11} className="shrink-0" />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {msg.role === "assistant" &&
                    msg.suggestedActions &&
                    msg.suggestedActions.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {msg.suggestedActions.map((action, aIdx) => {
                          const key = `${idx}-${aIdx}`;
                          const done = appliedActions[key];
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={done}
                              onClick={() => applySuggestedAction(action, key)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-electric-text/30 bg-electric-soft/85 text-electric-text hover:bg-electric-soft disabled:opacity-60 transition-colors cursor-pointer"
                            >
                              {done ? <Check size={13} /> : <Plus size={13} />}
                              <span>{done ? `Saved: ${action.title}` : `${action.label}: ${action.title}`}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                </div>
              </div>
            ))
          )}

          {busy && (
            <div className="flex items-start gap-3">
              <div className="h-8 w-8 rounded-md bg-ocean text-ocean-contrast flex items-center justify-center shrink-0">
                <Sparkles size={14} />
              </div>
              <div className="rounded-lg px-4 py-3 text-sm bg-surface-low border border-outline text-ink-muted">
                Reviewing your CareerOS workspace...
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={onSend}
          className="p-4 border-t border-divider flex items-end gap-3"
        >
          <textarea
            rows={1}
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!busy && input.trim()) {
                  onSend(e as unknown as React.FormEvent);
                }
              }
            }}
            placeholder="Ask your AI Career Agent anything... (Enter to send, Shift+Enter for new line)"
            disabled={busy}
            className="flex-1 px-4 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean resize-none max-h-32"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Send message"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            <Send size={16} />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>

      {/* Right Context Sidebar */}
      <div className="lg:col-span-4 space-y-4">
        <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-ink">
            Active configuration
          </h3>
          <div className="divide-y divide-divider text-xs">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">Model</span>
              <span className="font-mono font-semibold text-electric-text">
                {useSearch ? "gemini-4-hydrogen" : model}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">System role</span>
              <span className="font-medium text-ink">
                {ROLE_OPTIONS.find((r) => r.id === rolePreset)?.label || "Career Coach"}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-ink-secondary">Google Search</span>
              <span className="font-mono font-semibold text-ink">
                {useSearch ? "Active" : "Off"}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-ink">
            Connected workspace context
          </h3>
          <p className="text-xs text-ink-secondary leading-relaxed">
            Your agent reads these live records on every turn so advice reflects your actual progress:
          </p>
          <div className="divide-y divide-divider text-xs">
            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-secondary">Skills listed</span>
              <span className="font-mono font-semibold text-electric-text tabular-nums">
                {profile.skills.length}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-secondary">Roadmap tasks</span>
              <span className="font-mono font-semibold text-electric-text tabular-nums">
                {dash.completed}/{dash.taskCount} done
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-secondary">Portfolio projects</span>
              <span className="font-mono font-semibold text-electric-text tabular-nums">
                {dash.projectCount}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-secondary">Learning paths</span>
              <span className="font-mono font-semibold text-electric-text tabular-nums">
                {dash.learningCount}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-ink-secondary">Saved opportunities</span>
              <span className="font-mono font-semibold text-electric-text tabular-nums">
                {dash.opportunityCount}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-outline bg-surface p-5 space-y-2.5">
          <h3 className="font-display text-sm font-semibold text-ink">
            Suggested prompts
          </h3>
          <div className="space-y-2">
            {STARTER_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onInputChange(p)}
                className="w-full text-left px-3 py-2 rounded-md text-xs text-ink bg-surface-low hover:bg-surface-muted border border-outline flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <span className="line-clamp-2">{p}</span>
                <ArrowRight size={13} className="shrink-0 text-ink-muted" />
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-outline bg-surface p-4 flex items-start gap-2.5 text-xs text-ink-secondary">
          <ShieldCheck size={16} className="text-electric-text shrink-0 mt-0.5" />
          <span>
            AI guidance helps structure your plan. Verify external deadlines and requirements directly with organizations.
          </span>
        </div>
      </div>
    </div>
  );
}
