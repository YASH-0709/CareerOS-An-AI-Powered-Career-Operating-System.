import React from "react";
import { Download, ExternalLink, FileText, X } from "lucide-react";
import { safeExternalUrl } from "../api";
import type { LearningItem, Profile, Project, User } from "../types";
import {
  PDF_THEMES,
  type PdfPaperFormat,
  type PdfThemeId,
} from "../utils/generateProfilePdf";

interface ProfilePdfPreviewModalProps {
  user: User;
  profile: Profile;
  projects: Project[];
  learning: LearningItem[];
  resumeBullets: string[];
  includeProficiencies: boolean;
  includeEvidence: boolean;
  includeProjects: boolean;
  includeLearning: boolean;
  theme: PdfThemeId;
  paperFormat: PdfPaperFormat;
  onThemeChange: (theme: PdfThemeId) => void;
  onPaperFormatChange: (format: PdfPaperFormat) => void;
  onDownload: () => void;
  onClose: () => void;
}

function getTier(pct: number): string {
  if (pct >= 80) return "Advanced";
  if (pct >= 55) return "Proficient";
  return "Developing";
}

export function ProfilePdfPreviewModal({
  user,
  profile,
  projects,
  learning,
  resumeBullets,
  includeProficiencies,
  includeEvidence,
  includeProjects,
  includeLearning,
  theme,
  paperFormat,
  onThemeChange,
  onPaperFormatChange,
  onDownload,
  onClose,
}: ProfilePdfPreviewModalProps) {
  const palette = PDF_THEMES[theme] || PDF_THEMES.classic_botanical;

  const evidenceEntries = profile.skills
    .map((skill) => ({
      skill,
      items: (profile.skillEvidence?.[skill] || []).filter((ev) =>
        Boolean(safeExternalUrl(ev.url))
      ),
    }))
    .filter((entry) => entry.items.length > 0);
  const totalEvidenceCount = evidenceEntries.reduce(
    (sum, entry) => sum + entry.items.length,
    0
  );

  const metaParts = [
    profile.degree.trim(),
    profile.institution.trim(),
    profile.location.trim(),
    user.email.trim(),
  ].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 bg-canvas/80 flex items-center justify-center p-4"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] rounded-lg border border-outline bg-surface shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Modal Controls */}
        <div className="px-5 py-3.5 border-b border-divider flex flex-wrap items-center justify-between gap-3 bg-surface">
          <div className="flex items-center gap-2.5">
            <FileText size={17} className="text-electric-text shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                PDF Document Preview
              </h2>
              <p className="text-[11px] text-ink-muted">
                Inspect your styled Career Profile &amp; Resume Evidence sheet before downloading
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={theme}
              onChange={(e) => onThemeChange(e.target.value as PdfThemeId)}
              aria-label="Document style"
              className="px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            >
              {(Object.keys(PDF_THEMES) as PdfThemeId[]).map((tid) => (
                <option key={tid} value={tid}>
                  {PDF_THEMES[tid].label}
                </option>
              ))}
            </select>

            <select
              value={paperFormat}
              onChange={(e) => onPaperFormatChange(e.target.value as PdfPaperFormat)}
              aria-label="Paper size"
              className="px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            >
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
            </select>

            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors cursor-pointer"
            >
              <Download size={14} />
              Download PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Paper Sheet Viewport */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-surface-low">
          <div className="mx-auto max-w-[720px] bg-[#FFFFFF] text-[#1F1B18] shadow-md border border-[#DED6CA] overflow-hidden">
            {/* Top Accent Stripe */}
            <div
              className="h-1.5 w-full"
              style={{ backgroundColor: palette.accentHex }}
            />
            <div
              className="h-0.5 w-[28%]"
              style={{ backgroundColor: palette.highlightHex }}
            />

            <div className="p-7 sm:p-10 space-y-6">
              {/* Document Header */}
              <div className="pb-4 border-b border-[#D6CEC2] space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-[#1F1B18]">
                    {user.name || "CareerOS Profile"}
                  </h1>
                  <span className="text-[11px] font-mono text-[#686057]">
                    {profile.skills.length} Skills · {projects.length} Projects ·{" "}
                    {totalEvidenceCount} Verified Links
                  </span>
                </div>
                {profile.headline.trim() && (
                  <p
                    className="text-sm font-semibold"
                    style={{ color: palette.accentHex }}
                  >
                    {profile.headline}
                  </p>
                )}
                {metaParts.length > 0 && (
                  <p className="text-xs text-[#686057]">{metaParts.join(" · ")}</p>
                )}
              </div>

              {/* Professional Summary */}
              <section className="space-y-2">
                <div className="space-y-1">
                  <h2 className="font-display text-sm font-bold text-[#1F1B18]">
                    Professional Summary
                  </h2>
                  <div className="flex items-center">
                    <div
                      className="h-0.5 w-10"
                      style={{ backgroundColor: palette.highlightHex }}
                    />
                    <div className="h-px flex-1 bg-[#D6CEC2]" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[#333A42]">
                  {profile.bio.trim() || "No professional summary provided yet."}
                </p>
              </section>

              {/* Skills & Competencies */}
              {(profile.skills.length > 0 || profile.interests.length > 0) && (
                <section className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="font-display text-sm font-bold text-[#1F1B18]">
                      Skills &amp; Competencies
                    </h2>
                    <div className="flex items-center">
                      <div
                        className="h-0.5 w-10"
                        style={{ backgroundColor: palette.highlightHex }}
                      />
                      <div className="h-px flex-1 bg-[#D6CEC2]" />
                    </div>
                  </div>

                  {profile.skills.length > 0 &&
                    (includeProficiencies ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5">
                        {profile.skills.map((skill) => {
                          const raw = profile.skillProficiencies?.[skill];
                          const pct =
                            typeof raw === "number"
                              ? Math.min(100, Math.max(0, Math.round(raw)))
                              : 60;
                          return (
                            <div key={skill} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-[#1F1B18] truncate pr-2">
                                  {skill}
                                </span>
                                <span
                                  className="text-[11px] font-medium shrink-0"
                                  style={{ color: palette.accentHex }}
                                >
                                  {getTier(pct)} ({pct}%)
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-[#E8E2D6] overflow-hidden">
                                <div
                                  className="h-full"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: palette.accentHex,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-[#333A42]">
                        {profile.skills.join(" · ")}
                      </p>
                    ))}

                  {profile.interests.length > 0 && (
                    <p className="text-xs text-[#686057]">
                      Career Interests: {profile.interests.join(" · ")}
                    </p>
                  )}
                </section>
              )}

              {/* Resume Evidence & Certifications */}
              {includeEvidence && evidenceEntries.length > 0 && (
                <section className="space-y-2.5">
                  <div className="space-y-1">
                    <h2 className="font-display text-sm font-bold text-[#1F1B18]">
                      Resume Evidence &amp; Certifications ({totalEvidenceCount})
                    </h2>
                    <div className="flex items-center">
                      <div
                        className="h-0.5 w-10"
                        style={{ backgroundColor: palette.highlightHex }}
                      />
                      <div className="h-px flex-1 bg-[#D6CEC2]" />
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    {evidenceEntries.map((entry) => (
                      <div key={entry.skill} className="space-y-1">
                        <p className="text-xs font-bold text-[#1F1B18]">
                          {entry.skill}
                        </p>
                        <ul className="pl-4 space-y-1">
                          {entry.items.map((ev) => {
                            const safe = safeExternalUrl(ev.url);
                            return (
                              <li key={ev.id} className="text-xs text-[#333A42]">
                                <span className="font-semibold">
                                  {ev.kind === "certification"
                                    ? "Certification"
                                    : "Project Artifact"}
                                  : {ev.title}
                                </span>
                                {safe && (
                                  <a
                                    href={safe}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block text-[11px] underline truncate"
                                    style={{ color: palette.accentHex }}
                                  >
                                    {safe}{" "}
                                    <ExternalLink
                                      size={10}
                                      className="inline ml-0.5"
                                    />
                                  </a>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Portfolio Projects */}
              {includeProjects && (
                <section className="space-y-2.5">
                  <div className="space-y-1">
                    <h2 className="font-display text-sm font-bold text-[#1F1B18]">
                      Projects &amp; Proof of Work ({projects.length})
                    </h2>
                    <div className="flex items-center">
                      <div
                        className="h-0.5 w-10"
                        style={{ backgroundColor: palette.highlightHex }}
                      />
                      <div className="h-px flex-1 bg-[#D6CEC2]" />
                    </div>
                  </div>

                  {projects.length === 0 ? (
                    <p className="text-xs italic text-[#686057]">
                      No portfolio projects documented yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {projects.map((proj) => {
                        const safe = safeExternalUrl(proj.link);
                        return (
                          <div key={proj.id} className="space-y-0.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="text-xs font-bold text-[#1F1B18]">
                                {proj.title}
                              </p>
                              <span
                                className="text-[11px] font-semibold shrink-0"
                                style={{ color: palette.accentHex }}
                              >
                                {proj.status || "In Progress"}
                              </span>
                            </div>
                            {proj.tech_stack && (
                              <p
                                className="text-[11px]"
                                style={{ color: palette.accentHex }}
                              >
                                Stack: {proj.tech_stack}
                              </p>
                            )}
                            {proj.description && (
                              <p className="text-xs text-[#333A42] leading-relaxed">
                                {proj.description}
                              </p>
                            )}
                            {safe && (
                              <p className="text-[11px] text-[#686057] truncate">
                                {safe}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Coursework */}
              {includeLearning && learning.length > 0 && (
                <section className="space-y-2">
                  <div className="space-y-1">
                    <h2 className="font-display text-sm font-bold text-[#1F1B18]">
                      Coursework &amp; Continuous Learning ({learning.length})
                    </h2>
                    <div className="flex items-center">
                      <div
                        className="h-0.5 w-10"
                        style={{ backgroundColor: palette.highlightHex }}
                      />
                      <div className="h-px flex-1 bg-[#D6CEC2]" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    {learning.map((course) => (
                      <div key={course.id} className="text-xs">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-bold text-[#1F1B18]">
                            {course.title}
                          </span>
                          <span
                            className="font-mono text-[11px]"
                            style={{ color: palette.accentHex }}
                          >
                            {Math.round(Number(course.progress) || 0)}%
                          </span>
                        </div>
                        {course.provider && (
                          <p className="text-[11px] text-[#686057]">
                            Provider: {course.provider}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Resume Bullets */}
              {resumeBullets.length > 0 && (
                <section className="space-y-2">
                  <div className="space-y-1">
                    <h2 className="font-display text-sm font-bold text-[#1F1B18]">
                      Highlighted Resume Bullets
                    </h2>
                    <div className="flex items-center">
                      <div
                        className="h-0.5 w-10"
                        style={{ backgroundColor: palette.highlightHex }}
                      />
                      <div className="h-px flex-1 bg-[#D6CEC2]" />
                    </div>
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#333A42]">
                    {resumeBullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
