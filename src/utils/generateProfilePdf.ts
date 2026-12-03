import { jsPDF } from "jspdf";
import { safeExternalUrl } from "../api";
import type { LearningItem, Profile, Project, User } from "../types";

export type PdfThemeId = "classic_botanical" | "executive_navy" | "editorial_slate";
export type PdfPaperFormat = "a4" | "letter";

export interface PdfThemePalette {
  id: PdfThemeId;
  label: string;
  accent: [number, number, number];
  highlight: [number, number, number];
  ink: [number, number, number];
  body: [number, number, number];
  muted: [number, number, number];
  rule: [number, number, number];
  track: [number, number, number];
  tintBg: [number, number, number];
  accentHex: string;
  highlightHex: string;
}

export const PDF_THEMES: Record<PdfThemeId, PdfThemePalette> = {
  classic_botanical: {
    id: "classic_botanical",
    label: "Classic Botanical",
    accent: [31, 77, 58],
    highlight: [199, 154, 59],
    ink: [31, 27, 24],
    body: [51, 58, 66],
    muted: [104, 96, 87],
    rule: [214, 206, 194],
    track: [232, 226, 214],
    tintBg: [246, 243, 237],
    accentHex: "#1F4D3A",
    highlightHex: "#C79A3B",
  },
  executive_navy: {
    id: "executive_navy",
    label: "Executive Navy",
    accent: [30, 58, 95],
    highlight: [148, 114, 62],
    ink: [20, 26, 36],
    body: [49, 60, 74],
    muted: [96, 107, 122],
    rule: [206, 214, 224],
    track: [227, 233, 240],
    tintBg: [243, 246, 250],
    accentHex: "#1E3A5F",
    highlightHex: "#94723E",
  },
  editorial_slate: {
    id: "editorial_slate",
    label: "Editorial Slate",
    accent: [44, 42, 40],
    highlight: [122, 112, 98],
    ink: [24, 23, 22],
    body: [58, 56, 54],
    muted: [110, 105, 99],
    rule: [214, 211, 206],
    track: [230, 228, 224],
    tintBg: [247, 246, 243],
    accentHex: "#2C2A28",
    highlightHex: "#7A7062",
  },
};

export interface ProfilePdfOptions {
  user: User;
  profile: Profile;
  projects: Project[];
  learning?: LearningItem[];
  resumeBullets?: string[];
  includeProficiencies?: boolean;
  includeEvidence?: boolean;
  includeProjects?: boolean;
  includeLearning?: boolean;
  theme?: PdfThemeId;
  paperFormat?: PdfPaperFormat;
}

function toPdfSafeText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, " -- ")
    .replace(/\u2013/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u2192/g, "->")
    .replace(/\u2022/g, "-")
    .replace(/[^\x20-\xFF\n]/g, "")
    .trim();
}

function proficiencyTierLabel(score: number): string {
  if (score >= 80) return "Advanced";
  if (score >= 55) return "Proficient";
  return "Developing";
}

export function generateCareerProfilePdf({
  user,
  profile,
  projects,
  learning = [],
  resumeBullets = [],
  includeProficiencies = true,
  includeEvidence = true,
  includeProjects = true,
  includeLearning = true,
  theme = "classic_botanical",
  paperFormat = "a4",
}: ProfilePdfOptions): string {
  const palette = PDF_THEMES[theme] || PDF_THEMES.classic_botanical;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: paperFormat,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const maxLineWidth = pageWidth - marginX * 2;
  const bottomMargin = 20;
  let y = 18;

  // Editorial top accent stripe on page 1
  doc.setFillColor(...palette.accent);
  doc.rect(0, 0, pageWidth, 2.6, "F");
  doc.setFillColor(...palette.highlight);
  doc.rect(0, 2.6, pageWidth * 0.28, 0.7, "F");

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - bottomMargin) {
      doc.addPage();
      doc.setFillColor(...palette.accent);
      doc.rect(0, 0, pageWidth, 1.2, "F");
      y = 18;
    }
  };

  const drawDivider = () => {
    doc.setDrawColor(...palette.rule);
    doc.setLineWidth(0.32);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 6;
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(13);
    doc.setFont("times", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...palette.ink);
    doc.text(toPdfSafeText(title), marginX, y);
    y += 2.4;
    doc.setDrawColor(...palette.highlight);
    doc.setLineWidth(0.6);
    doc.line(marginX, y, marginX + 18, y);
    doc.setDrawColor(...palette.rule);
    doc.setLineWidth(0.2);
    doc.line(marginX + 19, y, pageWidth - marginX, y);
    y += 5.5;
  };

  const drawWrappedText = (
    text: string,
    fontSize: number,
    color: [number, number, number],
    fontStyle: "normal" | "bold" | "italic" = "normal",
    lineSpacing = 4.7,
    indent = 0,
    fontFamily: "helvetica" | "times" = "helvetica"
  ) => {
    const clean = toPdfSafeText(text);
    if (!clean) return;
    doc.setFont(fontFamily, fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(clean, maxLineWidth - indent) as string[];
    for (const line of lines) {
      ensureSpace(lineSpacing + 1.2);
      doc.text(line, marginX + indent, y);
      y += lineSpacing;
    }
  };

  const drawClickableLink = (
    label: string,
    url: string,
    fontSize = 8.6,
    indent = 0,
    color: [number, number, number] = palette.accent
  ) => {
    const safeUrl = safeExternalUrl(url);
    if (!safeUrl) return;
    ensureSpace(5.4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const safeLabel = toPdfSafeText(label);
    const truncated =
      safeLabel.length > 92 ? `${safeLabel.slice(0, 89)}...` : safeLabel;
    doc.textWithLink(truncated, marginX + indent, y, { url: safeUrl });
    y += 4.4;
  };

  // --- Header Card Strip ---
  const evidenceEntries = profile.skills
    .map((skill) => ({
      skill,
      items: (profile.skillEvidence?.[skill] || []).filter((ev) =>
        Boolean(safeExternalUrl(ev.url))
      ),
    }))
    .filter((entry) => entry.items.length > 0);
  const totalEvidenceLinks = evidenceEntries.reduce(
    (sum, entry) => sum + entry.items.length,
    0
  );

  doc.setFont("times", "bold");
  doc.setFontSize(22);
  doc.setTextColor(...palette.ink);
  doc.text(toPdfSafeText(user.name || "CareerOS Profile"), marginX, y);

  // Subtle right-aligned summary badge text
  const badgeText = toPdfSafeText(
    `${profile.skills.length} Skills  ·  ${projects.length} Projects  ·  ${totalEvidenceLinks} Verified Links`
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(...palette.muted);
  doc.text(badgeText, pageWidth - marginX, y - 1, { align: "right" });
  y += 6.2;

  if (profile.headline.trim()) {
    drawWrappedText(profile.headline, 11, palette.accent, "bold", 5.2);
    y += 0.6;
  }

  const metaParts = [
    profile.degree.trim(),
    profile.institution.trim(),
    profile.location.trim(),
    user.email.trim(),
  ]
    .map(toPdfSafeText)
    .filter(Boolean);

  if (metaParts.length > 0) {
    drawWrappedText(metaParts.join("  ·  "), 9.3, palette.muted, "normal", 4.5);
  }

  y += 2;
  drawDivider();

  // --- Professional Summary ---
  drawSectionHeading("Professional Summary");
  drawWrappedText(
    profile.bio.trim() || "No professional summary provided yet.",
    10,
    palette.body,
    "normal",
    4.9
  );
  y += 4;

  // --- Skills & Competencies ---
  if (profile.skills.length > 0 || profile.interests.length > 0) {
    drawSectionHeading("Skills & Competencies");

    if (profile.skills.length > 0) {
      const profMap = profile.skillProficiencies || {};
      const hasRatings =
        includeProficiencies &&
        profile.skills.some((s) => typeof profMap[s] === "number");

      if (hasRatings) {
        const colGap = 10;
        const colWidth = (maxLineWidth - colGap) / 2;

        for (let i = 0; i < profile.skills.length; i += 2) {
          ensureSpace(11.5);
          const rowSkills = profile.skills.slice(i, i + 2);
          rowSkills.forEach((skill, colIdx) => {
            const x = marginX + colIdx * (colWidth + colGap);
            const pct =
              typeof profMap[skill] === "number"
                ? Math.min(100, Math.max(0, Math.round(profMap[skill])))
                : 60;

            doc.setFont("helvetica", "bold");
            doc.setFontSize(9.1);
            doc.setTextColor(...palette.ink);
            const cleanSkill = toPdfSafeText(skill);
            const nameClip =
              cleanSkill.length > 24 ? `${cleanSkill.slice(0, 21)}...` : cleanSkill;
            doc.text(nameClip, x, y);

            doc.setFont("helvetica", "normal");
            doc.setFontSize(8.2);
            doc.setTextColor(...palette.accent);
            doc.text(`${proficiencyTierLabel(pct)} (${pct}%)`, x + colWidth, y, {
              align: "right",
            });

            const barY = y + 1.9;
            doc.setFillColor(...palette.track);
            doc.rect(x, barY, colWidth, 1.6, "F");
            doc.setFillColor(...palette.accent);
            doc.rect(x, barY, (colWidth * pct) / 100, 1.6, "F");
          });
          y += 8.6;
        }
        y += 1;
      } else {
        drawWrappedText(
          profile.skills.join("  ·  "),
          9.8,
          palette.body,
          "normal",
          4.8
        );
        y += 1.8;
      }
    }

    if (profile.interests.length > 0) {
      drawWrappedText(
        `Career Interests: ${profile.interests.join("  ·  ")}`,
        9.2,
        palette.muted,
        "normal",
        4.6
      );
    }
    y += 4;
  }

  // --- Verified Resume Evidence & Certifications ---
  if (includeEvidence && evidenceEntries.length > 0) {
    drawSectionHeading(
      `Resume Evidence & Certifications (${totalEvidenceLinks})`
    );
    for (const entry of evidenceEntries) {
      ensureSpace(10);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.4);
      doc.setTextColor(...palette.ink);
      doc.text(toPdfSafeText(entry.skill), marginX, y);
      y += 4.3;

      for (const ev of entry.items) {
        const kindLabel =
          ev.kind === "certification" ? "Certification" : "Project Artifact";
        const safeTitle = toPdfSafeText(ev.title);
        ensureSpace(9.2);
        doc.setFillColor(...palette.highlight);
        doc.circle(marginX + 2.5, y - 1.1, 0.75, "F");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.8);
        doc.setTextColor(...palette.body);
        doc.text(`${kindLabel}: ${safeTitle}`, marginX + 5.2, y);
        y += 4;

        drawClickableLink(ev.url, ev.url, 8.2, 5.2, palette.accent);
      }
      y += 1.5;
    }
    y += 2.5;
  }

  // --- Portfolio Projects ---
  if (includeProjects) {
    drawSectionHeading(`Projects & Proof of Work (${projects.length})`);
    if (projects.length === 0) {
      drawWrappedText(
        "No portfolio projects documented yet.",
        9.6,
        palette.muted,
        "italic",
        4.8
      );
      y += 3;
    } else {
      projects.forEach((project, index) => {
        ensureSpace(22);

        const cleanTitle = toPdfSafeText(project.title);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.4);
        doc.setTextColor(...palette.ink);
        const titleLines = doc.splitTextToSize(
          cleanTitle,
          maxLineWidth - 30
        ) as string[];
        doc.text(titleLines[0] || cleanTitle, marginX, y);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.2);
        doc.setTextColor(...palette.accent);
        doc.text(
          toPdfSafeText(project.status || "In Progress"),
          pageWidth - marginX,
          y,
          { align: "right" }
        );
        y += 4.7;

        if (titleLines.length > 1) {
          drawWrappedText(
            titleLines.slice(1).join(" "),
            10.4,
            palette.ink,
            "bold",
            4.7
          );
        }

        if (project.tech_stack.trim()) {
          const stack = project.tech_stack
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .join("  ·  ");
          if (stack) {
            drawWrappedText(`Stack: ${stack}`, 8.9, palette.accent, "normal", 4.3);
          }
        }

        if (project.description.trim()) {
          drawWrappedText(project.description, 9.5, palette.body, "normal", 4.6);
        }

        const validUrl = safeExternalUrl(project.link);
        if (validUrl) {
          drawClickableLink(validUrl, validUrl, 8.3, 0, palette.muted);
        }

        if (index < projects.length - 1) {
          y += 3.5;
        }
      });
      y += 4;
    }
  }

  // --- Coursework & Upskilling ---
  if (includeLearning && learning.length > 0) {
    drawSectionHeading(`Coursework & Continuous Learning (${learning.length})`);
    for (const course of learning) {
      ensureSpace(12);
      const pct = Math.min(
        100,
        Math.max(0, Math.round(Number(course.progress) || 0))
      );
      const cleanCourseTitle = toPdfSafeText(course.title);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.7);
      doc.setTextColor(...palette.ink);
      const titleLines = doc.splitTextToSize(
        cleanCourseTitle,
        maxLineWidth - 22
      ) as string[];
      doc.text(titleLines[0] || cleanCourseTitle, marginX, y);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.6);
      doc.setTextColor(...palette.accent);
      doc.text(`${pct}%`, pageWidth - marginX, y, { align: "right" });
      y += 4.4;

      if (titleLines.length > 1) {
        drawWrappedText(
          titleLines.slice(1).join(" "),
          9.7,
          palette.ink,
          "bold",
          4.4
        );
      }

      if (course.provider?.trim()) {
        drawWrappedText(
          `Provider: ${course.provider.trim()}`,
          8.8,
          palette.muted,
          "normal",
          4.2
        );
      }

      const courseUrl = safeExternalUrl(course.url);
      if (courseUrl) {
        drawClickableLink(courseUrl, courseUrl, 8.3, 0, palette.muted);
      }
      y += 1.6;
    }
    y += 2;
  }

  // --- Highlighted Resume Bullets ---
  if (resumeBullets.length > 0) {
    drawSectionHeading("Highlighted Resume Bullets");
    for (const bullet of resumeBullets) {
      ensureSpace(10);
      doc.setFillColor(...palette.accent);
      doc.circle(marginX + 2.1, y - 1.1, 0.72, "F");
      drawWrappedText(bullet, 9.5, palette.body, "normal", 4.6, 5.2);
      y += 1;
    }
  }

  // --- Page Footers ---
  const totalPages = doc.getNumberOfPages();
  const dateLabel = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...palette.rule);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 14, pageWidth - marginX, pageHeight - 14);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...palette.muted);
    doc.text(
      toPdfSafeText(`CareerOS Profile · Generated ${dateLabel}`),
      marginX,
      pageHeight - 9.5
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 9.5, {
      align: "right",
    });
  }

  const safeSlug = (user.name || "careeros-profile")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const filename = `${safeSlug || "careeros"}-career-profile.pdf`;
  doc.save(filename);
  return filename;
}
