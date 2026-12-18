import React, { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import type { ModalState, ResourceType } from "../types";

interface ItemModalProps {
  modal: ModalState;
  onClose: () => void;
  onSave: (
    resource: ResourceType,
    payload: Record<string, string | number>,
    editId?: number
  ) => Promise<void>;
}

export function ItemModal({ modal, onClose, onSave }: ItemModalProps) {
  const [form, setForm] = useState<Record<string, string | number>>({
    title: "",
    category: "Roadmap",
    due_date: "",
    status: modal.resource === "projects" ? "In Progress" : modal.resource === "opportunities" ? "Saved" : "Pending",
    description: "",
    tech_stack: "",
    link: "",
    organization: "",
    type: "Internship",
    deadline: "",
    provider: "",
    progress: 0,
    url: "",
    ...(modal.defaults || {}),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [busy, onClose]);

  const setField = (key: string, value: string | number) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(modal.resource, form, modal.editId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save item.");
      setBusy(false);
    }
  }

  const inputClass =
    "w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean";
  const labelClass =
    "block text-sm font-medium text-ink-secondary mb-1.5";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modal.title}
      className="fixed inset-0 z-50 bg-canvas/75 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-outline bg-surface p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-divider">
          <h2 className="font-display text-lg font-bold text-ink">
            {modal.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {modal.resource === "tasks" && (
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Task title</label>
              <input
                required
                autoFocus
                value={String(form.title || "")}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="e.g. Complete REST API authentication module"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Category</label>
                <select
                  value={String(form.category || "Roadmap")}
                  onChange={(e) => setField("category", e.target.value)}
                  className={inputClass}
                >
                  <option value="Roadmap">Roadmap</option>
                  <option value="Learning">Learning</option>
                  <option value="Project">Project</option>
                  <option value="Career">Career</option>
                  <option value="Application">Application</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Status</label>
                <select
                  value={String(form.status || "Pending")}
                  onChange={(e) => setField("status", e.target.value)}
                  className={inputClass}
                >
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
            <div>
              <label className={labelClass}>Due date</label>
              <input
                type="date"
                value={String(form.due_date || "")}
                onChange={(e) => setField("due_date", e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        )}

        {modal.resource === "learning" && (
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Course or skill</label>
              <input
                required
                autoFocus
                value={String(form.title || "")}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="e.g. Algorithms & Data Structures"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Provider</label>
              <input
                value={String(form.provider || "")}
                onChange={(e) => setField("provider", e.target.value)}
                placeholder="e.g. Coursera, MIT OCW, Self-study"
                className={inputClass}
              />
            </div>
            <div>
              <label className={`${labelClass} tabular-nums`}>
                Completion progress: {form.progress}%
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={Number(form.progress || 0)}
                onChange={(e) => setField("progress", Number(e.target.value))}
                className="w-full accent-ocean"
              />
            </div>
            <div>
              <label className={labelClass}>Resource link</label>
              <input
                type="url"
                value={String(form.url || "")}
                onChange={(e) => setField("url", e.target.value)}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
          </div>
        )}

        {modal.resource === "projects" && (
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Project name</label>
              <input
                required
                autoFocus
                value={String(form.title || "")}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="e.g. Campus Study Group Matcher"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Description</label>
              <textarea
                rows={3}
                value={String(form.description || "")}
                onChange={(e) => setField("description", e.target.value)}
                placeholder="What problem does it solve and what did you build?"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Tech stack</label>
                <input
                  value={String(form.tech_stack || "")}
                  onChange={(e) => setField("tech_stack", e.target.value)}
                  placeholder="React, TypeScript, SQLite"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Status</label>
                <select
                  value={String(form.status || "In Progress")}
                  onChange={(e) => setField("status", e.target.value)}
                  className={inputClass}
                >
                  <option value="Planned">Planned</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
            <div>
              <label className={labelClass}>Repository or demo URL</label>
              <input
                type="url"
                value={String(form.link || "")}
                onChange={(e) => setField("link", e.target.value)}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
          </div>
        )}

        {modal.resource === "opportunities" && (
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Opportunity title</label>
              <input
                required
                autoFocus
                value={String(form.title || "")}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="e.g. Summer Engineering Internship"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Organization</label>
                <input
                  value={String(form.organization || "")}
                  onChange={(e) => setField("organization", e.target.value)}
                  placeholder="Company or host"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Type</label>
                <select
                  value={String(form.type || "Internship")}
                  onChange={(e) => setField("type", e.target.value)}
                  className={inputClass}
                >
                  {[
                    "Internship",
                    "Job",
                    "Hackathon",
                    "Competition",
                    "Scholarship",
                    "Event",
                    "Program",
                    "Other",
                  ].map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Deadline</label>
                <input
                  type="date"
                  value={String(form.deadline || "")}
                  onChange={(e) => setField("deadline", e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Status</label>
                <select
                  value={String(form.status || "Saved")}
                  onChange={(e) => setField("status", e.target.value)}
                  className={inputClass}
                >
                  <option value="Saved">Saved</option>
                  <option value="Interested">Interested</option>
                  <option value="Applied">Applied</option>
                  <option value="Shortlisted">Shortlisted</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
            <div>
              <label className={labelClass}>Official link</label>
              <input
                type="url"
                value={String(form.link || "")}
                onChange={(e) => setField("link", e.target.value)}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
          </div>
        )}

        {error && (
          <p className="text-sm text-status-danger">{error}</p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-divider">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-md border border-outline text-ink-secondary hover:bg-surface-low cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 cursor-pointer"
          >
            <Check size={15} />
            {busy ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}
