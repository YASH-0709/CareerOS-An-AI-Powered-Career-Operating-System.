import React, { useEffect, useState } from "react";
import { Check, Download, FileText, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { request } from "../api";
import type { Profile, Project, User } from "../types";
import { generateCareerProfilePdf } from "../utils/generateProfilePdf";

interface IdentityViewProps {
  user: User;
  profile: Profile;
  projects: Project[];
  onSaveProfile: (next: Profile) => Promise<void>;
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
  onSaveProfile,
}: IdentityViewProps) {
  const [draft, setDraft] = useState<Profile>(profile);
  const [skillsText, setSkillsText] = useState(profile.skills.join(", "));
  const [interestsText, setInterestsText] = useState(profile.interests.join(", "));
  const [saving, setSaving] = useState(false);

  const [targetFocus, setTargetFocus] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [polished, setPolished] = useState<IdentityPolishResult | null>(null);
  const [includeAiBullets, setIncludeAiBullets] = useState(true);
  const [pdfNotice, setPdfNotice] = useState("");

  useEffect(() => {
    setDraft(profile);
    setSkillsText(profile.skills.join(", "));
    setInterestsText(profile.interests.join(", "));
  }, [profile]);

  const parseCsv = (val: string) =>
    val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const next: Profile = {
        ...draft,
        skills: parseCsv(skillsText),
        interests: parseCsv(interestsText),
      };
      await onSaveProfile(next);
      setDraft(next);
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

  const previewSkills = parseCsv(skillsText);
  const previewInterests = parseCsv(interestsText);

  function handleExportPdf() {
    const filename = generateCareerProfilePdf({
      user,
      profile: {
        ...draft,
        skills: previewSkills,
        interests: previewInterests,
      },
      projects,
      resumeBullets:
        includeAiBullets && polished?.resumeBullets?.length
          ? polished.resumeBullets
          : [],
    });
    setPdfNotice(`Downloaded ${filename}`);
    window.setTimeout(() => {
      setPdfNotice((curr) => (curr.includes(filename) ? "" : curr));
    }, 3500);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Editor Column */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 rounded-lg border border-outline bg-surface p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">
            Your professional profile
          </h2>
          <p className="text-sm text-ink-secondary">
            Keep your positioning up to date so your resume bullets, Career PDF, and AI coaching stay aligned.
          </p>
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
          <label className="block text-sm font-medium text-ink-secondary mb-1.5">
            Skills <span className="text-xs font-normal text-ink-muted">(comma separated)</span>
          </label>
          <input
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="Python, TypeScript, React, SQL"
            className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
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

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Check size={16} />
          {saving ? "Saving..." : "Save profile"}
        </button>
      </form>

      {/* Right Preview + PDF Export + AI Resume Evidence Column */}
      <div className="lg:col-span-5 space-y-6">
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

          <div className="space-y-1.5 pt-2 border-t border-divider">
            <p className="text-xs font-semibold text-ink">
              Skills
            </p>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {previewSkills.length ? previewSkills.join(" · ") : "Add your technical and soft skills"}
            </p>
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

          {polished?.resumeBullets?.length ? (
            <label className="flex items-center gap-2 pt-2 border-t border-divider text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={includeAiBullets}
                onChange={(e) => setIncludeAiBullets(e.target.checked)}
                className="rounded border-ink-muted accent-ocean"
              />
              <span>Include AI-drafted resume bullets in PDF</span>
            </label>
          ) : null}

          <div className="pt-3 border-t border-divider flex flex-col gap-3">
            <button
              type="button"
              onClick={handleExportPdf}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors cursor-pointer"
            >
              <Download size={15} />
              Export Career Profile PDF
            </button>

            {pdfNotice && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-status-ok">
                <FileText size={13} />
                {pdfNotice}
              </p>
            )}

            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <ShieldCheck size={14} className="text-electric-text shrink-0" />
              <span>Saved privately in your CareerOS account.</span>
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
    </div>
  );
}
