import React, { useState } from "react";
import { ArrowRight, Compass, ImagePlus, Lightbulb, Plus, SearchCheck, Sparkles, X } from "lucide-react";
import { request } from "../api";
import type { LearningItem, ModuleId, Profile, Project, ResourceType } from "../types";
import { CareerPathSimulator } from "./CareerPathSimulator";

interface DiscoverViewProps {
  profile: Profile;
  projects: Project[];
  learning: LearningItem[];
  onNavigate: (page: ModuleId) => void;
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
}

interface DiscoveryRecommendation {
  track: string;
  fitReason: string;
  keySkills: string[];
  starterProject: string;
}

interface SemanticMatchItem {
  id: string;
  kind: string;
  title: string;
  subtitle: string;
  tags: string[];
  similarity: number;
}

const CAREER_TRACKS = [
  {
    name: "Software & Technology",
    description:
      "Design and build web applications, APIs, developer platforms, and reliable software systems.",
    skills: ["Programming", "System Design", "Version Control"],
    starterRole: "Software Engineering Intern",
  },
  {
    name: "Data & Applied AI",
    description:
      "Turn raw datasets into predictive models, intelligent workflows, and measurable decisions.",
    skills: ["Python", "Statistics", "SQL", "Machine Learning"],
    starterRole: "Data Science / ML Intern",
  },
  {
    name: "Design & Product",
    description:
      "Shape intuitive digital products through user research, interaction design, and clear prioritization.",
    skills: ["User Empathy", "Prototyping", "Product Strategy"],
    starterRole: "Product Design / PM Intern",
  },
  {
    name: "Core & Embedded Engineering",
    description:
      "Engineer physical, hardware, robotics, and real-time control systems from simulation to deployment.",
    skills: ["C / C++", "Physics", "Systems Thinking"],
    starterRole: "Hardware / Embedded Intern",
  },
  {
    name: "Business & Entrepreneurship",
    description:
      "Validate market needs, align teams, and build sustainable ventures from early experiments.",
    skills: ["Communication", "Analytics", "Execution"],
    starterRole: "Growth / Strategy Analyst",
  },
  {
    name: "Research & Higher Studies",
    description:
      "Investigate open scientific questions, publish findings, and advance foundational methods.",
    skills: ["Literature Review", "Technical Writing", "Experimentation"],
    starterRole: "Undergraduate Research Assistant",
  },
];

export function DiscoverView({
  profile,
  projects,
  learning,
  onNavigate,
  onQuickAdd,
}: DiscoverViewProps) {
  const [curiosity, setCuriosity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recommendations, setRecommendations] = useState<DiscoveryRecommendation[]>([]);
  const [savedProjects, setSavedProjects] = useState<Record<string, boolean>>({});

  // Smart Semantic Search & Match (gemini-embedding-2)
  const [semanticQuery, setSemanticQuery] = useState("");
  const [semanticUseProfile, setSemanticUseProfile] = useState(true);
  const [semanticImage, setSemanticImage] = useState<{
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [semanticBusy, setSemanticBusy] = useState(false);
  const [semanticError, setSemanticError] = useState("");
  const [semanticMatches, setSemanticMatches] = useState<SemanticMatchItem[]>([]);
  const [semanticMeta, setSemanticMeta] = useState<{
    evaluatedCount: number;
    usedMultimodalImage: boolean;
  } | null>(null);

  function handleSemanticImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setSemanticError("Please select a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setSemanticError("Please choose an image smaller than 6 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      const base64 = comma >= 0 ? result.slice(comma + 1) : result;
      setSemanticImage({ base64, mimeType: file.type, name: file.name });
      setSemanticError("");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function runSemanticMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!semanticQuery.trim() && !semanticUseProfile && !semanticImage) {
      setSemanticError("Enter a topic, include your profile, or attach a reference image.");
      return;
    }
    setSemanticBusy(true);
    setSemanticError("");
    try {
      const res = await request<{
        matches: SemanticMatchItem[];
        evaluatedCount: number;
        usedMultimodalImage: boolean;
      }>("/ai/semantic-match", {
        method: "POST",
        body: JSON.stringify({
          query: semanticQuery.trim(),
          useProfile: semanticUseProfile,
          imageBase64: semanticImage?.base64 || "",
          mimeType: semanticImage?.mimeType || "",
        }),
      });
      setSemanticMatches(res.matches || []);
      setSemanticMeta({
        evaluatedCount: res.evaluatedCount,
        usedMultimodalImage: res.usedMultimodalImage,
      });
    } catch (err: unknown) {
      setSemanticError(err instanceof Error ? err.message : "Could not run semantic matching.");
    } finally {
      setSemanticBusy(false);
    }
  }

  async function runDiscoveryAI(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await request<{ recommendations: DiscoveryRecommendation[] }>("/agent/assist", {
        method: "POST",
        body: JSON.stringify({
          mode: "discover",
          goal: curiosity.trim() || "Suggest career directions that match my profile and skills.",
        }),
      });
      setRecommendations(res.recommendations || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not generate recommendations.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveStarterProject(rec: DiscoveryRecommendation) {
    await onQuickAdd("projects", {
      title: rec.starterProject,
      description: `Starter proof project for ${rec.track}. ${rec.fitReason}`,
      tech_stack: rec.keySkills.join(", "),
      status: "Planned",
      link: "",
    });
    setSavedProjects((prev) => ({ ...prev, [rec.track]: true }));
  }

  return (
    <div className="space-y-8">
      {/* Editorial Guidance Banner */}
      <div className="rounded-lg border border-outline bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <Lightbulb size={20} className="text-electric-text shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-base font-semibold text-ink">
              Start with curiosity, not pressure
            </h2>
            <p className="text-sm text-ink-secondary mt-1">
              Explore broad fields, test ideas with small projects, and refine your profile as your interests evolve.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("Professional Identity")}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink whitespace-nowrap shrink-0 cursor-pointer"
        >
          Update skills & interests
          <ArrowRight size={15} />
        </button>
      </div>

      {/* Career Path & Growth Timeline Simulator */}
      <CareerPathSimulator
        profile={profile}
        projects={projects}
        learning={learning}
        onQuickAdd={onQuickAdd}
        onNavigate={onNavigate}
      />

      {/* Personalized AI Direction Explorer */}
      <section className="rounded-lg border border-outline bg-surface p-6 space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">
            Personalized path finder
          </h3>
          <p className="text-sm text-ink-secondary mt-0.5">
            Ask CareerOS AI to evaluate your current profile ({profile.skills.length} skills,{" "}
            {profile.interests.length} interests) and propose tailored directions.
          </p>
        </div>

        <form onSubmit={runDiscoveryAI} className="flex flex-col sm:flex-row gap-3">
          <input
            value={curiosity}
            onChange={(e) => setCuriosity(e.target.value)}
            placeholder="What problems excite you? e.g. I enjoy building tools for students and working with data"
            className="flex-1 px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles size={15} />
            {busy ? "Analyzing profile..." : "Find my best paths"}
          </button>
        </form>

        {error && (
          <p className="text-sm text-status-danger">{error}</p>
        )}

        {recommendations.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {recommendations.map((rec) => (
              <div
                key={rec.track}
                className="rounded-md bg-surface-low/80 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <h4 className="font-display text-base font-semibold text-ink">
                    {rec.track}
                  </h4>
                  <p className="text-sm text-ink-secondary leading-relaxed">
                    {rec.fitReason}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Key skills: {rec.keySkills.join(" · ")}
                  </p>
                  <div className="pt-2 border-t border-divider">
                    <p className="text-xs font-medium text-ink-muted">
                      Recommended starter project
                    </p>
                    <p className="text-sm font-semibold text-ink mt-0.5">
                      {rec.starterProject}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savedProjects[rec.track]}
                  onClick={() => handleSaveStarterProject(rec)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-outline bg-surface hover:bg-surface-muted text-ink disabled:opacity-60 cursor-pointer"
                >
                  <Plus size={14} />
                  {savedProjects[rec.track] ? "Added to Build & Showcase" : "Save starter project"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Smart Semantic Search & Match (gemini-embedding-2) */}
      <section className="rounded-lg border border-outline bg-surface p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-ink flex items-center gap-2">
              <SearchCheck size={18} className="text-electric-text shrink-0" />
              Smart Semantic Search &amp; Match
            </h3>
            <p className="text-sm text-ink-secondary mt-0.5">
              Rank career tracks, your projects, saved opportunities, and courses using vector similarity across text, profile skills, and optional reference images.
            </p>
          </div>
          <span className="font-mono text-[11px] text-ink-muted shrink-0">
            gemini-embedding-2
          </span>
        </div>

        <form onSubmit={runSemanticMatch} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              value={semanticQuery}
              onChange={(e) => setSemanticQuery(e.target.value)}
              placeholder="e.g. distributed APIs, applied ML prototypes, or product research"
              className="flex-1 px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
            <button
              type="submit"
              disabled={semanticBusy}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SearchCheck size={15} />
              {semanticBusy ? "Matching..." : "Find Semantic Matches"}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={semanticUseProfile}
                  onChange={(e) => setSemanticUseProfile(e.target.checked)}
                  className="rounded border-outline text-ocean focus:ring-ocean"
                />
                <span>Include my CareerOS skills &amp; profile ({profile.skills.length} skills)</span>
              </label>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink cursor-pointer">
                <ImagePlus size={14} className="text-electric-text" />
                <span>{semanticImage ? semanticImage.name : "Attach diagram or screenshot (optional)"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleSemanticImageChange}
                  className="hidden"
                />
              </label>

              {semanticImage && (
                <button
                  type="button"
                  onClick={() => setSemanticImage(null)}
                  className="inline-flex items-center gap-1 text-ink-muted hover:text-status-danger cursor-pointer"
                >
                  <X size={13} />
                  Remove image
                </button>
              )}
            </div>
          </div>
        </form>

        {semanticError && <p className="text-sm text-status-danger">{semanticError}</p>}

        {semanticMatches.length > 0 && (
          <div className="space-y-3 pt-1">
            {semanticMeta && (
              <p className="text-xs text-ink-muted tabular-nums">
                Ranked top {semanticMatches.length} of {semanticMeta.evaluatedCount} items by cosine similarity
                {semanticMeta.usedMultimodalImage ? " (text + image embedding)" : ""}.
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {semanticMatches.map((match) => {
                const targetModule: ModuleId =
                  match.kind === "Project"
                    ? "Build & Showcase"
                    : match.kind === "Learning"
                    ? "Learn & Upskill"
                    : match.kind === "Career Track"
                    ? "AI Career Agent"
                    : "Opportunities";
                return (
                  <div
                    key={match.id}
                    className="rounded-md border border-outline bg-surface-low/80 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-electric-text uppercase tracking-wide">
                          {match.kind}
                        </span>
                        <span className="font-mono text-xs font-bold text-ink tabular-nums">
                          {match.similarity}% match
                        </span>
                      </div>
                      <h4 className="font-display text-sm font-semibold text-ink">
                        {match.title}
                      </h4>
                      <p className="text-xs text-ink-secondary leading-relaxed">
                        {match.subtitle}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-divider">
                      <span className="text-[11px] text-ink-muted truncate">
                        {match.tags.slice(0, 3).join(" · ")}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate(targetModule)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline shrink-0 cursor-pointer"
                      >
                        Open
                        <ArrowRight size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Core Exploration Directory */}
      <section className="space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">
            Explore career directions
          </h3>
          <p className="text-sm text-ink-secondary">
            Compare foundational tracks and explore deeper questions with your AI Career Agent.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CAREER_TRACKS.map((track) => (
            <div
              key={track.name}
              className="rounded-lg border border-outline bg-surface p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Compass size={18} className="text-electric-text" />
                  <span className="text-xs text-ink-muted">
                    {track.starterRole}
                  </span>
                </div>
                <h4 className="font-display text-base font-semibold text-ink">
                  {track.name}
                </h4>
                <p className="text-sm text-ink-secondary leading-relaxed">
                  {track.description}
                </p>
                <p className="text-xs text-ink-muted pt-1">
                  {track.skills.join(" · ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("AI Career Agent")}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-electric-text hover:underline w-fit cursor-pointer"
              >
                Explore with AI Agent
                <ArrowRight size={14} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
