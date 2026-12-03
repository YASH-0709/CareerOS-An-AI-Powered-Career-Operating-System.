import React, { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import type { ModalState, Project } from "../types";
import { ProjectGallery } from "./ProjectGallery";

interface ProjectsViewProps {
  projects: Project[];
  onOpenModal: (modal: ModalState) => void;
  onUpdateProjectStatus: (project: Project, status: string) => void;
  onDeleteProject: (id: number) => void;
}

export function ProjectsView({
  projects,
  onOpenModal,
  onUpdateProjectStatus,
  onDeleteProject,
}: ProjectsViewProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const matchStatus = statusFilter === "All" || p.status === statusFilter;
      const matchQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tech_stack.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [projects, query, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-outline bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">
            Make your skills visible
          </h2>
          <p className="text-sm text-ink-secondary mt-1">
            Document real projects, technical trade-offs, and live links as proof of what you can build.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenModal({ resource: "projects", title: "Add portfolio project" })
          }
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus size={16} />
          Add project
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects or stack..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-md bg-surface border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface-muted border border-outline rounded-lg overflow-x-auto">
          {["All", "Planned", "In Progress", "Completed"].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Project Gallery (Grid & List Views) */}
      <ProjectGallery
        projects={filtered}
        totalCount={projects.length}
        onOpenModal={onOpenModal}
        onUpdateProjectStatus={onUpdateProjectStatus}
        onDeleteProject={onDeleteProject}
      />
    </div>
  );
}
