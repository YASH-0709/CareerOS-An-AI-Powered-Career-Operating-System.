import React, { useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  Clock,
  FolderKanban,
  Layers,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { safeExternalUrl } from "../api";
import type { ModalState, Project } from "../types";

export type GalleryViewMode = "grid" | "list";

interface ProjectGalleryProps {
  projects: Project[];
  totalCount: number;
  onOpenModal: (modal: ModalState) => void;
  onUpdateProjectStatus: (project: Project, status: string) => void;
  onDeleteProject: (id: number) => void;
}

function parseTechStack(raw: string): string[] {
  return raw
    ? raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
}

function getMonogram(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  }
  return (title.trim().slice(0, 2) || "PR").toUpperCase();
}

function StatusReadout({ status }: { status: string }) {
  if (status === "Completed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-ok whitespace-nowrap">
        <CheckCircle2 size={13} aria-hidden="true" />
        <span>Completed</span>
      </span>
    );
  }
  if (status === "In Progress") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-warn whitespace-nowrap">
        <Clock size={13} aria-hidden="true" />
        <span>In Progress</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted whitespace-nowrap">
      <CircleDashed size={13} aria-hidden="true" />
      <span>{status || "Planned"}</span>
    </span>
  );
}

export function ProjectGallery({
  projects,
  totalCount,
  onOpenModal,
  onUpdateProjectStatus,
  onDeleteProject,
}: ProjectGalleryProps) {
  const [viewMode, setViewMode] = useState<GalleryViewMode>("grid");
  const [pinnedPreviewId, setPinnedPreviewId] = useState<number | null>(null);

  const togglePinnedPreview = (id: number) => {
    setPinnedPreviewId((curr) => (curr === id ? null : id));
  };

  return (
    <div className="space-y-4">
      {/* Gallery Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-muted tabular-nums">
          {totalCount === 0
            ? "0 projects in portfolio"
            : `Showing ${projects.length} of ${totalCount} ${
                totalCount === 1 ? "project" : "projects"
              } · Hover any project to preview its tech stack`}
        </p>

        <div
          role="group"
          aria-label="Project gallery layout"
          className="inline-flex items-center gap-1 p-1 bg-surface-muted border border-outline rounded-lg shrink-0"
        >
          <button
            type="button"
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ocean ${
              viewMode === "grid"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <LayoutGrid size={14} aria-hidden="true" />
            <span>Grid</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ocean ${
              viewMode === "list"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <List size={14} aria-hidden="true" />
            <span>List</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {projects.length === 0 ? (
        <div className="rounded-lg border border-outline bg-surface p-12 text-center">
          <FolderKanban size={26} className="mx-auto text-ink-muted mb-2" />
          <p className="text-sm font-semibold text-ink">
            {totalCount === 0
              ? "Your portfolio starts with one project"
              : "No projects match your current filter"}
          </p>
          <p className="text-xs text-ink-secondary mt-1 mb-4">
            {totalCount === 0
              ? "Add a project you are planning or actively building."
              : "Clear your search or try a different status."}
          </p>
          {totalCount === 0 && (
            <button
              type="button"
              onClick={() =>
                onOpenModal({ resource: "projects", title: "Add portfolio project" })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
            >
              <Plus size={14} /> Add first project
            </button>
          )}
        </div>
      ) : viewMode === "grid" ? (
        /* Visual Card Grid View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => {
            const validLink = safeExternalUrl(project.link);
            const stackItems = parseTechStack(project.tech_stack);
            const monogram = getMonogram(project.title);
            const isPinned = pinnedPreviewId === project.id;

            return (
              <article
                key={project.id}
                className="group rounded-lg border border-outline bg-surface overflow-hidden flex flex-col justify-between transition-colors duration-200 hover:border-electric"
              >
                <div>
                  {/* Visual Showcase Header with Hover Quick Stack Preview */}
                  <div className="relative h-36 bg-surface-low border-b border-divider overflow-hidden p-5 flex flex-col justify-between">
                    {/* Subtle Architectural Grid Texture */}
                    <svg
                      aria-hidden="true"
                      className="absolute inset-0 h-full w-full opacity-25 pointer-events-none"
                    >
                      <defs>
                        <pattern
                          id={`grid-${project.id}`}
                          width="20"
                          height="20"
                          patternUnits="userSpaceOnUse"
                        >
                          <path
                            d="M 20 0 L 0 0 0 20"
                            fill="none"
                            stroke="var(--border-subtle)"
                            strokeWidth="0.75"
                          />
                        </pattern>
                      </defs>
                      <rect width="100%" height="100%" fill={`url(#grid-${project.id})`} />
                    </svg>

                    {/* Resting Visual Layer */}
                    <div
                      className={`relative z-10 h-full flex flex-col justify-between transition-all duration-200 ${
                        isPinned
                          ? "opacity-0 -translate-y-1"
                          : "group-hover:opacity-0 group-hover:-translate-y-1"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="h-10 w-10 rounded-md border border-outline bg-surface flex items-center justify-center font-display text-sm font-bold text-ink tracking-tight">
                          {monogram}
                        </div>
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          {stackItems.length > 0
                            ? `${stackItems.length} ${
                                stackItems.length === 1 ? "tool" : "tools"
                              }`
                            : "No stack"}
                        </span>
                      </div>

                      <div className="flex items-end justify-between gap-2">
                        <p className="text-xs font-medium text-ink-secondary truncate">
                          {stackItems.length > 0
                            ? stackItems.slice(0, 3).join(" · ")
                            : "Add tech stack to preview"}
                        </p>
                        <span className="text-[11px] font-medium text-electric-text whitespace-nowrap shrink-0">
                          Hover preview
                        </span>
                      </div>
                    </div>

                    {/* Hover / Pinned Tech Stack Preview Layer */}
                    <div
                      className={`absolute inset-0 z-20 bg-auth-hero text-[#FAF8F5] p-5 flex flex-col justify-between transition-all duration-200 ${
                        isPinned
                          ? "opacity-100 translate-y-0"
                          : "opacity-0 translate-y-2 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EBC969]">
                          <Layers size={13} aria-hidden="true" />
                          Tech stack preview
                        </span>
                        <span className="font-mono text-[11px] text-[#A49B8E] tabular-nums">
                          {stackItems.length}{" "}
                          {stackItems.length === 1 ? "tech" : "techs"}
                        </span>
                      </div>

                      {stackItems.length > 0 ? (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                          {stackItems.slice(0, 6).map((tech, idx) => (
                            <div
                              key={`${project.id}-${tech}-${idx}`}
                              className="flex items-center gap-1.5 min-w-0"
                            >
                              <span
                                aria-hidden="true"
                                className="font-mono text-[11px] text-[#EBC969] shrink-0"
                              >
                                /
                              </span>
                              <span className="truncate font-medium text-[#FAF8F5]">
                                {tech}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[#D4CCC0] leading-relaxed">
                          No tech stack listed yet. Use Edit below to add languages or frameworks.
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-[#A49B8E] tabular-nums">
                        <span>
                          {stackItems.length > 6
                            ? `+${stackItems.length - 6} additional tools`
                            : validLink
                            ? "Live link attached"
                            : "Portfolio entry"}
                        </span>
                        <span>{project.status}</span>
                      </div>
                    </div>
                  </div>

                  {/* Card Details */}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <StatusReadout status={project.status} />

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title={
                            isPinned
                              ? "Hide pinned stack preview"
                              : "Pin tech stack preview"
                          }
                          aria-pressed={isPinned}
                          onClick={() => togglePinnedPreview(project.id)}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            isPinned
                              ? "bg-electric-soft text-electric-text"
                              : "text-ink-muted hover:text-electric-text hover:bg-surface-low"
                          }`}
                        >
                          <Layers size={14} />
                        </button>
                        <button
                          type="button"
                          title="Edit project"
                          onClick={() =>
                            onOpenModal({
                              resource: "projects",
                              title: "Edit project",
                              editId: project.id,
                              defaults: {
                                title: project.title,
                                description: project.description,
                                tech_stack: project.tech_stack,
                                link: project.link,
                                status: project.status,
                              },
                            })
                          }
                          className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          title="Delete project"
                          onClick={() => onDeleteProject(project.id)}
                          className="p-1.5 rounded-md text-ink-muted hover:text-status-danger hover:bg-status-danger-bg/40 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div>
                      <h3 className="font-display text-base font-semibold text-ink leading-snug">
                        {project.title}
                      </h3>
                      <p className="text-sm text-ink-secondary mt-1.5 leading-relaxed line-clamp-3">
                        {project.description || "No description added yet."}
                      </p>
                    </div>

                    {stackItems.length > 0 && (
                      <p className="text-xs text-ink-muted truncate">
                        {stackItems.join(" · ")}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-divider flex items-center justify-between gap-3">
                  <select
                    aria-label={`Status for ${project.title}`}
                    value={project.status}
                    onChange={(e) => onUpdateProjectStatus(project, e.target.value)}
                    className="text-xs font-medium px-2.5 py-1.5 rounded-md bg-canvas border border-outline text-ink cursor-pointer"
                  >
                    <option value="Planned">Planned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>

                  {validLink && (
                    <a
                      href={validLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline whitespace-nowrap shrink-0"
                    >
                      View project
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* Structured List View with Hover Quick Stack Preview */
        <div className="rounded-lg border border-outline bg-surface divide-y divide-divider overflow-hidden">
          {projects.map((project) => {
            const validLink = safeExternalUrl(project.link);
            const stackItems = parseTechStack(project.tech_stack);
            const monogram = getMonogram(project.title);

            return (
              <div
                key={project.id}
                className="group px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors duration-150 hover:bg-surface-low/80"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div className="h-10 w-10 rounded-md border border-outline bg-surface-low group-hover:border-electric group-hover:bg-electric-soft/75 flex items-center justify-center shrink-0 font-display text-xs font-bold text-ink-secondary group-hover:text-electric-text transition-colors duration-150">
                    {monogram}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3 className="font-display text-sm font-semibold text-ink leading-snug">
                        {project.title}
                      </h3>
                      <span aria-hidden="true" className="text-ink-muted text-xs">
                        ·
                      </span>
                      <StatusReadout status={project.status} />
                    </div>

                    <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2">
                      {project.description || "No description added yet."}
                    </p>

                    {/* Quick Tech Stack Preview Line */}
                    <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-ink-muted group-hover:text-electric-text transition-colors duration-150">
                        <Layers size={12} aria-hidden="true" />
                        <span>Stack preview:</span>
                      </span>
                      {stackItems.length > 0 ? (
                        <span className="font-mono text-ink-muted group-hover:text-ink transition-colors duration-150">
                          {stackItems.join(" / ")}
                        </span>
                      ) : (
                        <span className="text-ink-muted">
                          No tech stack added yet
                        </span>
                      )}
                      {stackItems.length > 0 && (
                        <span className="font-mono text-[11px] text-electric-text opacity-0 group-hover:opacity-100 transition-opacity duration-150 tabular-nums">
                          · {stackItems.length}{" "}
                          {stackItems.length === 1 ? "tool" : "tools"}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                  <select
                    aria-label={`Status for ${project.title}`}
                    value={project.status}
                    onChange={(e) => onUpdateProjectStatus(project, e.target.value)}
                    className="text-xs font-medium px-2.5 py-1.5 rounded-md bg-canvas border border-outline text-ink cursor-pointer"
                  >
                    <option value="Planned">Planned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>

                  {validLink && (
                    <a
                      href={validLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="View project"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold text-electric-text hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>View</span>
                      <ArrowUpRight size={13} />
                    </a>
                  )}

                  <button
                    type="button"
                    title="Edit project"
                    onClick={() =>
                      onOpenModal({
                        resource: "projects",
                        title: "Edit project",
                        editId: project.id,
                        defaults: {
                          title: project.title,
                          description: project.description,
                          tech_stack: project.tech_stack,
                          link: project.link,
                          status: project.status,
                        },
                      })
                    }
                    className="p-2 rounded-md text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer"
                  >
                    <Pencil size={15} />
                  </button>

                  <button
                    type="button"
                    title="Delete project"
                    onClick={() => onDeleteProject(project.id)}
                    className="p-2 rounded-md text-ink-muted hover:text-status-danger hover:bg-status-danger-bg/40 cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
