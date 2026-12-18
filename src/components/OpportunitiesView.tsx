import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Award,
  CalendarClock,
  Check,
  Globe,
  Pencil,
  Plus,
  Rocket,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { request, safeExternalUrl } from "../api";
import type { GroundedSource, ModalState, Opportunity, ResourceType } from "../types";

interface OpportunitiesViewProps {
  items: Opportunity[];
  onOpenModal: (modal: ModalState) => void;
  onUpdateStatus: (item: Opportunity, status: string) => void;
  onDeleteItem: (id: number) => void;
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
}

const TYPES = [
  "All",
  "Internship",
  "Job",
  "Hackathon",
  "Competition",
  "Scholarship",
  "Program",
  "Event",
];

function getDeadlineReadout(rawDeadline: string): {
  label: string;
  tone: "warn" | "danger" | "neutral";
} | null {
  const trimmed = rawDeadline.trim();
  if (!trimmed) return null;
  const target = new Date(`${trimmed}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays < 0) {
    return { label: `Past due (${trimmed})`, tone: "danger" };
  }
  if (diffDays === 0) {
    return { label: "Due today", tone: "danger" };
  }
  if (diffDays <= 7) {
    return { label: `Due in ${diffDays}d (${trimmed})`, tone: "warn" };
  }
  return { label: `Deadline ${trimmed}`, tone: "neutral" };
}

export function OpportunitiesView({
  items,
  onOpenModal,
  onUpdateStatus,
  onDeleteItem,
  onQuickAdd,
}: OpportunitiesViewProps) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [sortByDeadline, setSortByDeadline] = useState(true);

  const [liveQuery, setLiveQuery] = useState("");
  const [liveCategory, setLiveCategory] = useState("Internship");
  const [liveLocation, setLiveLocation] = useState("");
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [liveSummary, setLiveSummary] = useState("");
  const [liveSources, setLiveSources] = useState<GroundedSource[]>([]);
  const [savedUrls, setSavedUrls] = useState<Record<string, boolean>>({});

  async function runLiveSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = liveQuery.trim();
    if (!q || liveBusy) return;
    setLiveBusy(true);
    setLiveError("");
    try {
      const res = await request<{ summary: string; sources: GroundedSource[] }>(
        "/search/opportunities",
        {
          method: "POST",
          body: JSON.stringify({
            query: q,
            category: liveCategory,
            location: liveLocation.trim(),
          }),
        }
      );
      setLiveSummary(res.summary || "");
      setLiveSources(res.sources || []);
    } catch (err: unknown) {
      setLiveError(err instanceof Error ? err.message : "Could not run live opportunity search.");
    } finally {
      setLiveBusy(false);
    }
  }

  async function handleSaveSearchSource(src: GroundedSource) {
    const validUrl = safeExternalUrl(src.url);
    if (!validUrl) return;
    let host = "External Program";
    try {
      host = new URL(validUrl).hostname.replace(/^www\./, "");
    } catch {
      // Fallback host
    }
    await onQuickAdd("opportunities", {
      title: src.title || liveQuery.trim() || "Discovered Opportunity",
      organization: host,
      type: liveCategory === "Fellowship / Program" ? "Program" : liveCategory,
      deadline: "",
      link: validUrl,
      status: "Saved",
    });
    setSavedUrls((prev) => ({ ...prev, [validUrl]: true }));
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      const matchType = typeFilter === "All" || item.type === typeFilter;
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.organization.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q);
      return matchType && matchQuery;
    });

    if (!sortByDeadline) return list;

    return [...list].sort((a, b) => {
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline) return -1;
      if (b.deadline) return 1;
      return b.id - a.id;
    });
  }, [items, query, typeFilter, sortByDeadline]);

  const appliedOrShortlisted = items.filter(
    (i) => i.status === "Applied" || i.status === "Shortlisted"
  ).length;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-outline bg-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">
            Growth happens beyond the classroom
          </h2>
          <p className="text-sm text-ink-secondary mt-1 tabular-nums">
            {items.length} saved · {appliedOrShortlisted} active applications across hackathons, fellowships, scholarships, and internships.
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

      {/* Live Opportunity Search via Google Search Grounding */}
      <section className="rounded-lg border border-outline bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Globe size={18} className="text-electric-text shrink-0" />
            <div>
              <h3 className="font-display text-base font-semibold text-ink">
                Live Opportunity Search
              </h3>
              <p className="text-xs text-ink-secondary">
                Search current internships, hackathons, fellowships, and scholarships using Google Search grounding.
              </p>
            </div>
          </div>
          {liveSummary && (
            <button
              type="button"
              onClick={() => {
                setLiveSummary("");
                setLiveSources([]);
                setLiveError("");
              }}
              className="text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              Clear results
            </button>
          )}
        </div>

        <form onSubmit={runLiveSearch} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            value={liveQuery}
            onChange={(e) => setLiveQuery(e.target.value)}
            placeholder="e.g. Summer 2027 AI engineering internships or open-source fellowships"
            className="md:col-span-6 px-3.5 py-2 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
          <select
            value={liveCategory}
            onChange={(e) => setLiveCategory(e.target.value)}
            aria-label="Opportunity category"
            className="md:col-span-2 px-3 py-2 text-xs font-medium rounded-md bg-canvas border border-outline text-ink"
          >
            <option value="Internship">Internship</option>
            <option value="Hackathon">Hackathon</option>
            <option value="Scholarship">Scholarship</option>
            <option value="Fellowship / Program">Fellowship / Program</option>
            <option value="Job">Job</option>
          </select>
          <input
            value={liveLocation}
            onChange={(e) => setLiveLocation(e.target.value)}
            placeholder="Location (optional)"
            className="md:col-span-2 px-3 py-2 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          />
          <button
            type="submit"
            disabled={liveBusy || !liveQuery.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <Globe size={14} />
            {liveBusy ? "Searching..." : "Search Web"}
          </button>
        </form>

        {liveError && <p className="text-xs text-status-danger">{liveError}</p>}

        {liveSummary && (
          <div className="rounded-md border border-outline bg-surface-low p-4 space-y-4">
            <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
              {liveSummary}
            </div>

            {liveSources.length > 0 && (
              <div className="pt-3 border-t border-divider space-y-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Grounded source links — click to inspect or save to your tracker
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {liveSources.map((src) => {
                    const validUrl = safeExternalUrl(src.url);
                    if (!validUrl) return null;
                    const saved = Boolean(savedUrls[validUrl]);
                    let host = validUrl;
                    try {
                      host = new URL(validUrl).hostname.replace(/^www\./, "");
                    } catch {
                      // fallback
                    }
                    return (
                      <div
                        key={validUrl}
                        className="rounded-md border border-outline bg-surface px-3 py-2.5 flex items-center justify-between gap-2.5"
                      >
                        <a
                          href={validUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-0 flex-1 group"
                        >
                          <p className="text-xs font-semibold text-ink truncate group-hover:text-electric-text flex items-center gap-1">
                            <span className="truncate">{src.title || host}</span>
                            <ArrowUpRight size={12} className="shrink-0" />
                          </p>
                          <p className="text-[11px] text-ink-muted truncate">{host}</p>
                        </a>
                        <button
                          type="button"
                          disabled={saved}
                          onClick={() => void handleSaveSearchSource(src)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-outline bg-surface-low hover:bg-surface-muted text-ink disabled:opacity-60 shrink-0 cursor-pointer"
                        >
                          {saved ? <Check size={12} /> : <Plus size={12} />}
                          {saved ? "Saved" : "Save"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search opportunities or organizations..."
              className="w-full pl-9 pr-8 py-2 text-sm rounded-md bg-surface border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSortByDeadline((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sortByDeadline
                ? "border-ocean bg-electric-soft/75 text-electric-text"
                : "border-outline bg-surface text-ink-secondary hover:text-ink"
            }`}
          >
            <CalendarClock size={14} />
            <span className="hidden sm:inline">Soonest deadline</span>
          </button>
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
            const deadline = getDeadlineReadout(item.deadline);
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
                    <p className="text-xs text-ink-muted mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5">
                      <span>{item.organization || "Organization"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.type}</span>
                      {deadline && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              deadline.tone === "danger"
                                ? "font-semibold text-status-danger"
                                : deadline.tone === "warn"
                                ? "font-semibold text-status-warn"
                                : "text-ink-muted"
                            }
                          >
                            {deadline.label}
                          </span>
                        </>
                      )}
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
