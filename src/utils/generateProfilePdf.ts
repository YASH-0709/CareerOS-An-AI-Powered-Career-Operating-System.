import { jsPDF } from "jspdf";
import { safeExternalUrl } from "../api";
import type { Profile, Project, User } from "../types";

export interface ProfilePdfOptions {
  user: User;
  profile: Profile;
  projects: Project[];
  resumeBullets?: string[];
}

export function generateCareerProfilePdf({
  user,
  profile,
  projects,
  resumeBullets = [],
}: ProfilePdfOptions): string {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const maxLineWidth = pageWidth - marginX * 2;
  const bottomMargin = 18;
  let y = 20;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - bottomMargin) {
      doc.addPage();
      y = 20;
    }
  };

  const drawDivider = () => {
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 6;
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(12);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(31, 27, 24);
    doc.text(title, marginX, y);
    y += 2.5;
    doc.setDrawColor(199, 154, 59);
    doc.setLineWidth(0.55);
    doc.line(marginX, y, marginX + 16, y);
    y += 5.5;
  };

  const drawWrappedText = (
    text: string,
    fontSize: number,
    color: [number, number, number],
    fontStyle: "normal" | "bold" | "italic" = "normal",
    lineSpacing = 4.8,
    indent = 0
  ) => {
    if (!text.trim()) return;
    doc.setFont("helvetica", fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text.trim(), maxLineWidth - indent) as string[];
    for (const line of lines) {
      ensureSpace(lineSpacing + 1);
      doc.text(line, marginX + indent, y);
      y += lineSpacing;
    }
  };

  // --- Header ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(31, 27, 24);
  doc.text(user.name || "CareerOS Profile", marginX, y);
  y += 6.5;

  if (profile.headline.trim()) {
    drawWrappedText(profile.headline, 11, [31, 77, 58], "bold", 5.2);
    y += 0.5;
  }

  const metaParts = [
    profile.degree.trim(),
    profile.institution.trim(),
    profile.location.trim(),
    user.email.trim(),
  ].filter(Boolean);

  if (metaParts.length > 0) {
    drawWrappedText(metaParts.join("  ·  "), 9.5, [71, 85, 105], "normal", 4.5);
  }

  y += 2;
  drawDivider();

  // --- Bio / Summary ---
  drawSectionHeading("Professional Summary");
  drawWrappedText(
    profile.bio.trim() || "No professional summary provided yet.",
    10,
    [51, 65, 85],
    "normal",
    5
  );
  y += 4;

  // --- Skills & Interests ---
  if (profile.skills.length > 0 || profile.interests.length > 0) {
    drawSectionHeading("Skills & Interests");
    if (profile.skills.length > 0) {
      drawWrappedText(
        `Skills: ${profile.skills.join(" · ")}`,
        9.8,
        [30, 41, 59],
        "normal",
        4.8
      );
      y += 1.5;
    }
    if (profile.interests.length > 0) {
      drawWrappedText(
        `Career Interests: ${profile.interests.join(" · ")}`,
        9.8,
        [71, 85, 105],
        "normal",
        4.8
      );
    }
    y += 4;
  }

  // --- Projects ---
  drawSectionHeading(`Projects & Proof of Work (${projects.length})`);
  if (projects.length === 0) {
    drawWrappedText(
      "No portfolio projects documented yet.",
      9.8,
      [100, 116, 139],
      "italic",
      4.8
    );
    y += 3;
  } else {
    projects.forEach((project, index) => {
      ensureSpace(22);

      // Project Title & Status on same row
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      const titleLines = doc.splitTextToSize(project.title, maxLineWidth - 28) as string[];
      doc.text(titleLines[0] || project.title, marginX, y);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(project.status || "In Progress", pageWidth - marginX, y, {
        align: "right",
      });
      y += 4.8;

      if (titleLines.length > 1) {
        drawWrappedText(titleLines.slice(1).join(" "), 10.5, [15, 23, 42], "bold", 4.8);
      }

      if (project.tech_stack.trim()) {
        const stack = project.tech_stack
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .join(" · ");
        if (stack) {
          drawWrappedText(`Stack: ${stack}`, 9, [31, 77, 58], "normal", 4.3);
        }
      }

      if (project.description.trim()) {
        drawWrappedText(project.description, 9.6, [51, 65, 85], "normal", 4.6);
      }

      const validUrl = safeExternalUrl(project.link);
      if (validUrl) {
        drawWrappedText(validUrl, 8.8, [71, 85, 105], "normal", 4.2);
      }

      if (index < projects.length - 1) {
        y += 3.5;
      }
    });
    y += 4;
  }

  // --- Optional AI-Drafted Impact Bullets ---
  if (resumeBullets.length > 0) {
    drawSectionHeading("Highlighted Resume Bullets");
    for (const bullet of resumeBullets) {
      ensureSpace(10);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.6);
      doc.setTextColor(51, 65, 85);
      doc.text("•", marginX + 1.5, y);
      drawWrappedText(bullet, 9.6, [51, 65, 85], "normal", 4.6, 5);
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
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`CareerOS Profile · Generated ${dateLabel}`, marginX, pageHeight - 10);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 10, {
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
