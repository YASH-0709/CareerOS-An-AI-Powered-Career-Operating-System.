import React, { useMemo, useState } from "react";
import { ArrowUpRight, Award, Pencil, Plus, Rocket, Search, Trash2 } from "lucide-react";
import { safeExternalUrl } from "../api";
import type { ModalState, Opportunity } from "../types";

interface OpportunitiesViewProps {
  items: Opportunity[];
  onOpenModal: (modal: ModalState) => void;
  onUpdateStatus: (item: Opportunity, status: string) => void;
  onDeleteItem: (id: number) => void;
}

const TYPES = ["All", "Internship", "Job", "Hackathon", "Competition", "Scholarship", "Program", "Event"];

export function OpportunitiesView({
  items,
  onOpenModal,
  onUpdateStatus,
  onDeleteItem,
}: OpportunitiesViewProps) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchType = typeFilter === "All" || item.type === typeFilter;
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.organization.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q);
      return matchType && matchQuery;
    });
  }, [items, query, typeFilter]);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-outline bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">
            Growth happens beyond the classroom
          </h2>
          <p className="text-sm text-ink-secondary mt-1">
            Track hackathons, fellowships, scholarships, competitions, and early-career programs in one place.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenModal({ resource: "opportunities", title: "Save opportunity" })
          }
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus size={16} />
          Save opportunity
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search opportunities or organizations..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-md bg-surface border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface-muted border border-outline rounded-lg overflow-x-auto">
          {TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                typeFilter === t
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-outline bg-surface p-12 text-center">
          <Rocket size={26} className="mx-auto text-ink-muted mb-2" />
          <p className="text-sm font-semibold text-ink">
            {items.length === 0
              ? "No opportunities saved yet"
              : "No opportunities match your filter"}
          </p>
          <p className="text-xs text-ink-secondary mt-1 mb-4">
            Save upcoming hackathons, scholarships, or internships to keep deadlines visible.
          </p>
          {items.length === 0 && (
            <button
              type="button"
              onClick={() =>
                onOpenModal({ resource: "opportunities", title: "Save opportunity" })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
            >
              <Plus size={14} /> Save first opportunity
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-outline bg-surface divide-y divide-divider">
          {filtered.map((item) => {
            const validLink = safeExternalUrl(item.link);
            return (
              <div
                key={item.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-surface-low/70 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Award
                    size={18}
                    className="text-electric-text shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                      {item.organization || "Organization"} · {item.type}
                      {item.deadline ? ` · Deadline ${item.deadline}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <select
                    aria-label={`Application status for ${item.title}`}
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
                      title="Open official link"
                      className="p-2 rounded-md text-ink-muted hover:text-electric-text hover:bg-surface-low"
                    >
                      <ArrowUpRight size={15} />
                    </a>
                  )}

                  <button
                    type="button"
                    title="Edit opportunity"
                    onClick={() =>
                      onOpenModal({
                        resource: "opportunities",
                        title: "Edit opportunity",
                        editId: item.id,
                        defaults: {
                          title: item.title,
                          organization: item.organization,
                          type: item.type,
                          deadline: item.deadline,
                          link: item.link,
                          status: item.status,
                        },
                      })
                    }
                    className="p-2 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer"
                  >
                    <Pencil size={15} />
                  </button>

                  <button
                    type="button"
                    title="Delete opportunity"
                    onClick={() => onDeleteItem(item.id)}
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
