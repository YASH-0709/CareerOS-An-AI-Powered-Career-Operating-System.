import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  Check,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderGit2,
  Link2,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { request, safeExternalUrl } from "../api";
import type {
  LearningHistoryPoint,
  LearningItem,
  ModuleId,
  Profile,
  Project,
  SkillEvidenceItem,
  User,
} from "../types";
import {
  generateCareerProfilePdf,
  PDF_THEMES,
  type PdfPaperFormat,
  type PdfThemeId,
} from "../utils/generateProfilePdf";
import { ProfilePdfPreviewModal } from "./ProfilePdfPreviewModal";
import { SkillGrowthChart } from "./SkillGrowthChart";
import {
  getProficiencyTier,
  SkillRadarChart,
  type SkillRadarPoint,
} from "./SkillRadarChart";

interface IdentityViewProps {
  user: User;
  profile: Profile;
  projects: Project[];
  learning: LearningItem[];
  learningHistory: LearningHistoryPoint[];
  onSaveProfile: (next: Profile) => Promise<void>;
  onNavigate: (page: ModuleId) => void;
}

interface IdentityPolishResult {
  headline: string;
  bio: string;
  resumeBullets: string[];
}

export function IdentityView({
  user,
  profile,
  projects,
  learning,
  learningHistory,
  onSaveProfile,
  onNavigate,
}: IdentityViewProps) {
  const [draft, setDraft] = useState<Profile>(profile);
  const [skillsText, setSkillsText] = useState(profile.skills.join(", "));
  const [interestsText, setInterestsText] = useState(profile.interests.join(", "));
  const [proficiencies, setProficiencies] = useState<Record<string, number>>(
    profile.skillProficiencies || {}
  );
  const [skillEvidence, setSkillEvidence] = useState<Record<string, SkillEvidenceItem[]>>(
    profile.skillEvidence || {}
  );
  const [activeEvidenceSkill, setActiveEvidenceSkill] = useState<string | null>(null);
  const [evidenceKind, setEvidenceKind] = useState<"project" | "certification">("project");
  const [evidenceTitle, setEvidenceTitle] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [evidenceError, setEvidenceError] = useState("");
  const [saving, setSaving] = useState(false);

  const [targetFocus, setTargetFocus] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [polished, setPolished] = useState<IdentityPolishResult | null>(null);
  const [includeProficiencies, setIncludeProficiencies] = useState(true);
  const [includeSkillEvidence, setIncludeSkillEvidence] = useState(true);
  const [includeProjects, setIncludeProjects] = useState(true);
  const [includeCoursework, setIncludeCoursework] = useState(true);
  const [includeAiBullets, setIncludeAiBullets] = useState(true);
  const [pdfTheme, setPdfTheme] = useState<PdfThemeId>("classic_botanical");
  const [paperFormat, setPaperFormat] = useState<PdfPaperFormat>("a4");
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [pdfNotice, setPdfNotice] = useState("");

  const skillsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(profile);
    setSkillsText(profile.skills.join(", "));
    setInterestsText(profile.interests.join(", "));
    setProficiencies(profile.skillProficiencies || {});
    setSkillEvidence(profile.skillEvidence || {});
  }, [profile]);

  const parseCsv = (val: string) =>
    val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const previewSkills = useMemo(() => {
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const item of parseCsv(skillsText)) {
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }
    return unique;
  }, [skillsText]);

  const previewInterests = useMemo(() => parseCsv(interestsText), [interestsText]);

  const projectStacksText = useMemo(
    () => projects.map((p) => p.tech_stack || "").join(" ").toLowerCase(),
    [projects]
  );

  const workspaceEvidenceSuggestions = useMemo(() => {
    const options: Array<{
      key: string;
      title: string;
      url: string;
      kind: "project" | "certification";
      label: string;
    }> = [];
    for (const proj of projects) {
      const safe = safeExternalUrl(proj.link);
      if (safe) {
        options.push({
          key: `proj-${proj.id}`,
          title: proj.title,
          url: safe,
          kind: "project",
          label: `Project · ${proj.title}`,
        });
      }
    }
    for (const course of learning) {
      const safe = safeExternalUrl(course.url);
      if (safe) {
        options.push({
          key: `course-${course.id}`,
          title: course.provider ? `${course.title} (${course.provider})` : course.title,
          url: safe,
          kind: "certification",
          label: `Certification · ${course.title}`,
        });
      }
    }
    return options;
  }, [projects, learning]);

  const resolveSkillProficiency = (skill: string): number => {
    const direct = proficiencies[skill];
    if (typeof direct === "number" && Number.isFinite(direct)) {
      return Math.min(100, Math.max(0, Math.round(direct)));
    }
    const caseMatch = Object.entries(proficiencies).find(
      ([k]) => k.toLowerCase() === skill.toLowerCase()
    );
    if (caseMatch && Number.isFinite(caseMatch[1])) {
      return Math.min(100, Math.max(0, Math.round(caseMatch[1])));
    }
    return projectStacksText.includes(skill.toLowerCase()) ? 75 : 60;
  };

  const resolveSkillEvidence = (skill: string): SkillEvidenceItem[] => {
    const direct = skillEvidence[skill];
    if (Array.isArray(direct)) return direct;
    const caseMatch = Object.entries(skillEvidence).find(
      ([k]) => k.toLowerCase() === skill.toLowerCase()
    );
    return caseMatch && Array.isArray(caseMatch[1]) ? caseMatch[1] : [];
  };

  const buildResolvedMaps = (overrideEvidence?: Record<string, SkillEvidenceItem[]>) => {
    const nextProficiencies: Record<string, number> = {};
    const nextEvidence: Record<string, SkillEvidenceItem[]> = {};
    const sourceEvidence = overrideEvidence ?? skillEvidence;

    for (const skill of previewSkills) {
      nextProficiencies[skill] = resolveSkillProficiency(skill);
      const directEv = sourceEvidence[skill];
      const matchedEv =
        Array.isArray(directEv)
          ? directEv
          : Object.entries(sourceEvidence).find(
              ([k]) => k.toLowerCase() === skill.toLowerCase()
            )?.[1] || [];
      if (matchedEv.length > 0) {
        nextEvidence[skill] = matchedEv;
      }
    }
    return { nextProficiencies, nextEvidence };
  };

  const radarData: SkillRadarPoint[] = useMemo(
    () =>
      previewSkills.map((skill) => {
        const value = resolveSkillProficiency(skill);
        const evidenceItems = resolveSkillEvidence(skill);
        return {
          skill,
          shortLabel: skill.length > 14 ? `${skill.slice(0, 13)}…` : skill,
          proficiency: value,
          levelLabel: getProficiencyTier(value),
          evidenceCount: evidenceItems.length,
        };
      }),
    [previewSkills, proficiencies, skillEvidence, projectStacksText]
  );

  const totalEvidenceCount = useMemo(
    () =>
      previewSkills.reduce(
        (sum, skill) => sum + resolveSkillEvidence(skill).length,
        0
      ),
    [previewSkills, skillEvidence]
  );

  function handleSkillProficiencyChange(skill: string, value: number) {
    const clamped = Math.min(100, Math.max(0, Math.round(value)));
    setProficiencies((prev) => ({
      ...prev,
      [skill]: clamped,
    }));
  }

  function openEvidenceForm(skill: string) {
    if (activeEvidenceSkill === skill) {
      setActiveEvidenceSkill(null);
      setEvidenceError("");
      return;
    }
    setActiveEvidenceSkill(skill);
    setEvidenceKind("project");
    setEvidenceTitle("");
    setEvidenceUrl("");
    setEvidenceError("");
  }

  async function persistProfileWithMaps(
    nextProficiencies: Record<string, number>,
    nextEvidence: Record<string, SkillEvidenceItem[]>
  ) {
    const next: Profile = {
      ...draft,
      skills: previewSkills,
      skillProficiencies: nextProficiencies,
      skillEvidence: nextEvidence,
      interests: previewInterests,
    };
    await onSaveProfile(next);
    setDraft(next);
    setProficiencies(nextProficiencies);
    setSkillEvidence(nextEvidence);
  }

  async function handleAttachEvidence(skill: string) {
    const cleanTitle = evidenceTitle.trim();
    const safeUrl = safeExternalUrl(evidenceUrl.trim());
    if (!cleanTitle) {
      setEvidenceError("Enter an artifact or certification title.");
      return;
    }
    if (!safeUrl) {
      setEvidenceError("Enter a valid link starting with https:// or http://.");
      return;
    }

    const existing = resolveSkillEvidence(skill);
    if (existing.length >= 6) {
      setEvidenceError("You can attach up to 6 evidence links per skill.");
      return;
    }

    const newItem: SkillEvidenceItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle,
      url: safeUrl,
      kind: evidenceKind,
    };

    const updatedMap: Record<string, SkillEvidenceItem[]> = {
      ...skillEvidence,
      [skill]: [...existing, newItem],
    };

    setSaving(true);
    setEvidenceError("");
    try {
      const { nextProficiencies, nextEvidence } = buildResolvedMaps(updatedMap);
      await persistProfileWithMaps(nextProficiencies, nextEvidence);
      setActiveEvidenceSkill(null);
      setEvidenceTitle("");
      setEvidenceUrl("");
    } catch (err: unknown) {
      setEvidenceError(
        err instanceof Error ? err.message : "Could not attach evidence link."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveEvidence(skill: string, evidenceId: string) {
    const existing = resolveSkillEvidence(skill);
    const filtered = existing.filter((ev) => ev.id !== evidenceId);
    const updatedMap: Record<string, SkillEvidenceItem[]> = {
      ...skillEvidence,
      [skill]: filtered,
    };

    setSaving(true);
    try {
      const { nextProficiencies, nextEvidence } = buildResolvedMaps(updatedMap);
      await persistProfileWithMaps(nextProficiencies, nextEvidence);
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { nextProficiencies, nextEvidence } = buildResolvedMaps();
      await persistProfileWithMaps(nextProficiencies, nextEvidence);
    } finally {
      setSaving(false);
    }
  }

  async function handlePolishWithAI() {
    setAiBusy(true);
    setAiError("");
    try {
      const res = await request<{ identity: IdentityPolishResult }>("/agent/assist", {
        method: "POST",
        body: JSON.stringify({
          mode: "identity",
          goal: targetFocus.trim() || draft.headline || "Software & product internship",
        }),
      });
      setPolished(res.identity);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : "Could not polish identity.");
    } finally {
      setAiBusy(false);
    }
  }

  function applySuggestedIdentity() {
    if (!polished) return;
    setDraft((prev) => ({
      ...prev,
      headline: polished.headline || prev.headline,
      bio: polished.bio || prev.bio,
    }));
  }

  function handleExportPdf() {
    const { nextProficiencies, nextEvidence } = buildResolvedMaps();
    const filename = generateCareerProfilePdf({
      user,
      profile: {
        ...draft,
        skills: previewSkills,
        skillProficiencies: nextProficiencies,
        skillEvidence: nextEvidence,
        interests: previewInterests,
      },
      projects,
      learning,
      resumeBullets:
        includeAiBullets && polished?.resumeBullets?.length
          ? polished.resumeBullets
          : [],
      includeProficiencies,
      includeEvidence: includeSkillEvidence,
      includeProjects,
      includeLearning: includeCoursework,
      theme: pdfTheme,
      paperFormat,
    });
    setPdfNotice(`Downloaded ${filename}`);
    window.setTimeout(() => {
      setPdfNotice((curr) => (curr.includes(filename) ? "" : curr));
    }, 3500);
  }

  function handleFocusSkillsInput() {
    skillsInputRef.current?.focus();
    skillsInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const currentSkillAvg = useMemo(() => {
    if (radarData.length === 0) return null;
    return Math.round(
      radarData.reduce((sum, item) => sum + item.proficiency, 0) / radarData.length
    );
  }, [radarData]);

  const hasUnsavedChanges = useMemo(() => {
    if (
      draft.headline !== profile.headline ||
      draft.degree !== profile.degree ||
      draft.institution !== profile.institution ||
      draft.location !== profile.location ||
      draft.bio !== profile.bio
    ) {
      return true;
    }
    if (skillsText.trim() !== profile.skills.join(", ").trim()) return true;
    if (interestsText.trim() !== profile.interests.join(", ").trim()) return true;
    return previewSkills.some(
      (s) => resolveSkillProficiency(s) !== (profile.skillProficiencies?.[s] ?? resolveSkillProficiency(s))
    );
  }, [draft, profile, skillsText, interestsText, previewSkills, proficiencies]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Editor + Skill Growth Trend Column */}
      <div className="lg:col-span-7 space-y-6">
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-outline bg-surface p-6 space-y-5"
        >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              Your professional profile
            </h2>
            <p className="text-sm text-ink-secondary">
              Keep your positioning up to date so your resume bullets, Career PDF, and AI coaching stay aligned.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPdfPreview(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink transition-colors whitespace-nowrap cursor-pointer"
            >
              <Eye size={13} className="text-electric-text" />
              Preview
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download size={13} className="text-electric-text" />
              Export PDF
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-secondary mb-1.5">
            Professional headline
          </label>
          <input
            value={draft.headline}
            onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
            placeholder="e.g. Computer Science Sophomore · Full-Stack & Applied AI"
            className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-ink-secondary mb-1.5">
              Degree / program
            </label>
            <input
              value={draft.degree}
              onChange={(e) => setDraft({ ...draft, degree: e.target.value })}
              placeholder="e.g. B.Tech Computer Science"
              className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink-secondary mb-1.5">
              Institution
            </label>
            <input
              value={draft.institution}
              onChange={(e) => setDraft({ ...draft, institution: e.target.value })}
              placeholder="College or university"
              className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-secondary mb-1.5">
            Location
          </label>
          <input
            value={draft.location}
            onChange={(e) => setDraft({ ...draft, location: e.target.value })}
            placeholder="City, Country"
            className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-secondary mb-1.5">
            About you
          </label>
          <textarea
            rows={4}
            value={draft.bio}
            onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
            placeholder="What are you learning, building, and aiming toward?"
            className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
        </div>

        <div>
          <label
            htmlFor="identity-skills-input"
            className="block text-sm font-medium text-ink-secondary mb-1.5"
          >
            Skills <span className="text-xs font-normal text-ink-muted">(comma separated)</span>
          </label>
          <input
            id="identity-skills-input"
            ref={skillsInputRef}
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="Python, TypeScript, React, SQL"
            className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />

          {radarData.length > 0 && (
            <div className="mt-3 pt-3 border-t border-divider space-y-2">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span className="font-medium text-ink-secondary">
                  Skill proficiency &amp; evidence
                </span>
                <span className="tabular-nums">
                  {totalEvidenceCount}{" "}
                  {totalEvidenceCount === 1 ? "verified link" : "verified links"}
                </span>
              </div>
              <div className="divide-y divide-divider">
                {radarData.map((item) => {
                  const attached = resolveSkillEvidence(item.skill);
                  const isOpen = activeEvidenceSkill === item.skill;
                  return (
                    <div key={item.skill} className="py-2.5 space-y-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          title={item.skill}
                          className="text-xs font-medium text-ink w-24 sm:w-32 truncate shrink-0"
                        >
                          {item.skill}
                        </span>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          step={5}
                          value={item.proficiency}
                          aria-label={`${item.skill} proficiency percentage`}
                          onChange={(e) =>
                            handleSkillProficiencyChange(item.skill, Number(e.target.value))
                          }
                          className="flex-1 h-1.5 accent-ocean cursor-pointer"
                        />
                        <span className="text-[11px] text-ink-muted hidden sm:inline w-20 text-right shrink-0">
                          {item.levelLabel}
                        </span>
                        <span className="font-mono text-xs font-semibold text-electric-text tabular-nums w-10 text-right shrink-0">
                          {item.proficiency}%
                        </span>
                        <button
                          type="button"
                          onClick={() => openEvidenceForm(item.skill)}
                          aria-expanded={isOpen}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink-secondary hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Link2 size={11} />
                          {isOpen ? "Close" : "Evidence"}
                        </button>
                      </div>

                      {attached.length > 0 && (
                        <ul className="pl-3 space-y-1">
                          {attached.map((ev) => {
                            const safeUrl = safeExternalUrl(ev.url);
                            const KindIcon =
                              ev.kind === "certification" ? Award : FolderGit2;
                            return (
                              <li
                                key={ev.id}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <KindIcon
                                    size={12}
                                    className="text-electric-text shrink-0"
                                  />
                                  <span className="text-ink-muted shrink-0">
                                    {ev.kind === "certification"
                                      ? "Certification"
                                      : "Project"}
                                  </span>
                                  <span aria-hidden="true" className="text-ink-muted">
                                    ·
                                  </span>
                                  {safeUrl ? (
                                    <a
                                      href={safeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-medium text-ink hover:text-electric-text hover:underline truncate"
                                    >
                                      <span className="truncate">{ev.title}</span>
                                      <ExternalLink size={11} className="shrink-0" />
                                    </a>
                                  ) : (
                                    <span className="truncate text-ink-secondary">
                                      {ev.title}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={saving}
                                  title={`Remove ${ev.title}`}
                                  aria-label={`Remove ${ev.title}`}
                                  onClick={() => handleRemoveEvidence(item.skill, ev.id)}
                                  className="p-1 rounded text-ink-muted hover:text-status-danger cursor-pointer shrink-0"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {isOpen && (
                        <div className="rounded-md border border-outline bg-surface-low p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">
                              Attach proof for {item.skill}
                            </span>
                            <div className="inline-flex items-center rounded-md border border-outline bg-surface p-0.5">
                              <button
                                type="button"
                                onClick={() => setEvidenceKind("project")}
                                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                                  evidenceKind === "project"
                                    ? "bg-ocean text-ocean-contrast"
                                    : "text-ink-secondary hover:text-ink"
                                }`}
                              >
                                Project artifact
                              </button>
                              <button
                                type="button"
                                onClick={() => setEvidenceKind("certification")}
                                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                                  evidenceKind === "certification"
                                    ? "bg-ocean text-ocean-contrast"
                                    : "text-ink-secondary hover:text-ink"
                                }`}
                              >
                                Certification
                              </button>
                            </div>
                          </div>

                          {workspaceEvidenceSuggestions.length > 0 && (
                            <select
                              value=""
                              aria-label="Autofill from saved projects or courses"
                              onChange={(e) => {
                                const picked = workspaceEvidenceSuggestions.find(
                                  (opt) => opt.key === e.target.value
                                );
                                if (picked) {
                                  setEvidenceKind(picked.kind);
                                  setEvidenceTitle(picked.title);
                                  setEvidenceUrl(picked.url);
                                  setEvidenceError("");
                                }
                              }}
                              className="w-full px-2.5 py-1.5 text-xs rounded-md bg-canvas border border-outline text-ink-secondary focus:outline-none focus:ring-2 focus:ring-ocean"
                            >
                              <option value="">
                                Quick-pick from your saved projects or courses...
                              </option>
                              {workspaceEvidenceSuggestions.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              value={evidenceTitle}
                              onChange={(e) => setEvidenceTitle(e.target.value)}
                              placeholder={
                                evidenceKind === "certification"
                                  ? "e.g. AWS Cloud Practitioner"
                                  : "e.g. CampusLab GitHub Repo"
                              }
                              className="w-full px-2.5 py-1.5 text-xs rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                            />
                            <input
                              type="url"
                              value={evidenceUrl}
                              onChange={(e) => setEvidenceUrl(e.target.value)}
                              placeholder="https://..."
                              className="w-full px-2.5 py-1.5 text-xs rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                            />
                          </div>

                          {evidenceError && (
                            <p className="text-xs text-status-danger">{evidenceError}</p>
                          )}

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveEvidenceSkill(null);
                                setEvidenceError("");
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleAttachEvidence(item.skill)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 cursor-pointer whitespace-nowrap"
                            >
                              <Plus size={12} />
                              {saving ? "Saving..." : "Attach link"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-secondary mb-1.5">
            Career interests{" "}
            <span className="text-xs font-normal text-ink-muted">(comma separated)</span>
          </label>
          <input
            value={interestsText}
            onChange={(e) => setInterestsText(e.target.value)}
            placeholder="Applied AI, Product Engineering, Developer Tools"
            className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Check size={16} />
            {saving
              ? "Saving..."
              : hasUnsavedChanges
              ? "Save unsaved changes"
              : "Save profile"}
          </button>

          {hasUnsavedChanges && (
            <span className="text-xs font-medium text-status-warn">
              You have unsaved profile or skill edits
            </span>
          )}
        </div>
        </form>

        <SkillGrowthChart
          history={learningHistory}
          currentSkillAvg={currentSkillAvg}
          learningCount={learning.length}
          onOpenLearning={() => onNavigate("Learn & Upskill")}
        />
      </div>

      {/* Right Preview + Skill Radar + PDF Export + AI Resume Evidence Column */}
      <div className="lg:col-span-5 space-y-6">
        <SkillRadarChart data={radarData} onFocusSkills={handleFocusSkillsInput} />

        <div className="rounded-lg border border-outline bg-surface p-6 space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-md bg-ocean text-ocean-contrast font-display font-bold text-lg flex items-center justify-center shrink-0">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-ink truncate">
                {user.name}
              </h3>
              <p className="text-xs text-electric-text font-medium truncate">
                {draft.headline || "Add your professional headline"}
              </p>
            </div>
          </div>

          <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{draft.degree || "Degree / course"}</span>
            {draft.institution && (
              <>
                <span aria-hidden="true">·</span>
                <span>{draft.institution}</span>
              </>
            )}
            {draft.location && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin size={12} /> {draft.location}
                </span>
              </>
            )}
          </div>

          <p className="text-sm text-ink-secondary leading-relaxed pt-2 border-t border-divider">
            {draft.bio || "Your short professional introduction will appear here."}
          </p>

          <div className="space-y-2 pt-2 border-t border-divider">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-ink">
                Skills &amp; evidence
              </p>
              {totalEvidenceCount > 0 && (
                <span className="font-mono text-[11px] text-electric-text tabular-nums">
                  {totalEvidenceCount}{" "}
                  {totalEvidenceCount === 1 ? "link" : "links"}
                </span>
              )}
            </div>
            {previewSkills.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-xs text-ink-secondary leading-relaxed">
                  {previewSkills.join(" · ")}
                </p>
                {previewSkills.some((s) => resolveSkillEvidence(s).length > 0) && (
                  <ul className="space-y-1 pt-1 text-xs">
                    {previewSkills.flatMap((skill) =>
                      resolveSkillEvidence(skill).map((ev) => {
                        const safeUrl = safeExternalUrl(ev.url);
                        if (!safeUrl) return null;
                        return (
                          <li
                            key={`${skill}-${ev.id}`}
                            className="flex items-center gap-1.5 text-ink-secondary min-w-0"
                          >
                            <span className="font-semibold text-ink shrink-0">
                              {skill}
                            </span>
                            <span aria-hidden="true" className="text-ink-muted">
                              ·
                            </span>
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-electric-text hover:underline truncate"
                            >
                              <span className="truncate">{ev.title}</span>
                              <ExternalLink size={11} className="shrink-0" />
                            </a>
                          </li>
                        );
                      })
                    )}
                  </ul>
                )}
              </div>
            ) : (
              <p className="text-xs text-ink-secondary leading-relaxed">
                Add your technical and soft skills
              </p>
            )}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-divider">
            <p className="text-xs font-semibold text-ink">
              Interests
            </p>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {previewInterests.length ? previewInterests.join(" · ") : "Add areas you want to explore"}
            </p>
          </div>

          <div className="space-y-2 pt-2 border-t border-divider">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-ink">
                Projects included in PDF
              </p>
              <span className="font-mono text-xs text-electric-text tabular-nums">
                {projects.length}
              </span>
            </div>
            {projects.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-ink-secondary">
                {projects.slice(0, 3).map((proj) => (
                  <li key={proj.id} className="truncate">
                    <span className="font-semibold text-ink">
                      {proj.title}
                    </span>
                    {proj.tech_stack ? ` · ${proj.tech_stack}` : ""}
                  </li>
                ))}
                {projects.length > 3 && (
                  <li className="text-[11px] text-ink-muted tabular-nums">
                    +{projects.length - 3} more projects included
                  </li>
                )}
              </ul>
            ) : (
              <p className="text-xs text-ink-muted">
                Add projects in Build & Showcase to feature them on your PDF.
              </p>
            )}
          </div>

          <div className="space-y-3 pt-2 border-t border-divider">
            <p className="text-xs font-semibold text-ink">
              PDF layout &amp; sections
            </p>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">
                  Document style
                </label>
                <select
                  value={pdfTheme}
                  onChange={(e) => setPdfTheme(e.target.value as PdfThemeId)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                >
                  {(Object.keys(PDF_THEMES) as PdfThemeId[]).map((tid) => (
                    <option key={tid} value={tid}>
                      {PDF_THEMES[tid].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">
                  Paper size
                </label>
                <select
                  value={paperFormat}
                  onChange={(e) => setPaperFormat(e.target.value as PdfPaperFormat)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                >
                  <option value="a4">A4 (International)</option>
                  <option value="letter">US Letter</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-ink-secondary">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeProficiencies}
                  onChange={(e) => setIncludeProficiencies(e.target.checked)}
                  className="rounded border-ink-muted accent-ocean"
                />
                <span>Include skill proficiency ratings</span>
              </label>

              {totalEvidenceCount > 0 && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSkillEvidence}
                    onChange={(e) => setIncludeSkillEvidence(e.target.checked)}
                    className="rounded border-ink-muted accent-ocean"
                  />
                  <span>Include verified skill evidence links ({totalEvidenceCount})</span>
                </label>
              )}

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeProjects}
                  onChange={(e) => setIncludeProjects(e.target.checked)}
                  className="rounded border-ink-muted accent-ocean"
                />
                <span>Include portfolio projects ({projects.length})</span>
              </label>

              {learning.length > 0 && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCoursework}
                    onChange={(e) => setIncludeCoursework(e.target.checked)}
                    className="rounded border-ink-muted accent-ocean"
                  />
                  <span>Include coursework &amp; learning ({learning.length})</span>
                </label>
              )}

              {polished?.resumeBullets?.length ? (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAiBullets}
                    onChange={(e) => setIncludeAiBullets(e.target.checked)}
                    className="rounded border-ink-muted accent-ocean"
                  />
                  <span>Include AI-drafted resume bullets</span>
                </label>
              ) : null}
            </div>
          </div>

          <div className="pt-3 border-t border-divider flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowPdfPreview(true)}
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink transition-colors cursor-pointer"
              >
                <Eye size={15} className="text-electric-text" />
                Preview PDF
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors cursor-pointer"
              >
                <Download size={15} />
                Export PDF
              </button>
            </div>

            {pdfNotice && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-status-ok">
                <FileText size={13} />
                {pdfNotice}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-electric-text shrink-0" />
                Saved privately in your CareerOS account.
              </span>
              <span className="font-mono text-[11px] uppercase shrink-0">
                {paperFormat} PDF
              </span>
            </div>
          </div>
        </div>

        {/* AI Identity & Resume Bullet Assistant */}
        <div className="rounded-lg border border-outline bg-surface p-6 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-ink">
              AI resume & bio refiner
            </h3>
            <p className="text-xs text-ink-secondary mt-0.5">
              Generates a refined headline, bio, and project bullets from your saved Build & Showcase work.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={targetFocus}
              onChange={(e) => setTargetFocus(e.target.value)}
              placeholder="Target role (e.g. Backend SWE Intern)"
              className="flex-1 px-3 py-2 text-xs rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
            <button
              type="button"
              onClick={handlePolishWithAI}
              disabled={aiBusy}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles size={13} className="text-electric-text" />
              {aiBusy ? "Drafting..." : "Draft from projects"}
            </button>
          </div>

          {aiError && <p className="text-xs text-status-danger">{aiError}</p>}

          {polished && (
            <div className="space-y-3 pt-3 border-t border-divider text-xs">
              <div>
                <p className="font-semibold text-ink">Suggested headline</p>
                <p className="text-ink-secondary mt-0.5">{polished.headline}</p>
              </div>
              <div>
                <p className="font-semibold text-ink">Suggested bio</p>
                <p className="text-ink-secondary mt-0.5 leading-relaxed">
                  {polished.bio}
                </p>
              </div>
              <button
                type="button"
                onClick={applySuggestedIdentity}
                className="text-xs font-semibold text-electric-text hover:underline cursor-pointer"
              >
                Apply headline & bio to form
              </button>

              {polished.resumeBullets?.length > 0 && (
                <div className="pt-2 border-t border-divider">
                  <p className="font-semibold text-ink mb-1.5">
                    Resume bullet points
                  </p>
                  <ul className="space-y-1.5 list-disc pl-4 text-ink-secondary">
                    {polished.resumeBullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showPdfPreview && (
        <ProfilePdfPreviewModal
          user={user}
          profile={{
            ...draft,
            skills: previewSkills,
            skillProficiencies: buildResolvedMaps().nextProficiencies,
            skillEvidence: buildResolvedMaps().nextEvidence,
            interests: previewInterests,
          }}
          projects={projects}
          learning={learning}
          resumeBullets={
            includeAiBullets && polished?.resumeBullets?.length
              ? polished.resumeBullets
              : []
          }
          includeProficiencies={includeProficiencies}
          includeEvidence={includeSkillEvidence}
          includeProjects={includeProjects}
          includeLearning={includeCoursework}
          theme={pdfTheme}
          paperFormat={paperFormat}
          onThemeChange={setPdfTheme}
          onPaperFormatChange={setPaperFormat}
          onDownload={() => {
            handleExportPdf();
            setShowPdfPreview(false);
          }}
          onClose={() => setShowPdfPreview(false)}
        />
      )}
    </div>
  );
}
