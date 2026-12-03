import React, { useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Compass,
  FolderKanban,
  Layers,
  Moon,
  Sparkles,
  Sun,
  Target,
} from "lucide-react";
import { request, setAuthToken } from "../api";
import { googleSignIn } from "../firebase";
import type { User } from "../types";
import { GoogleSignInButton } from "./GoogleSignInButton";

interface AuthScreenProps {
  onAuth: (user: User) => void;
  dark: boolean;
  onToggleTheme: () => void;
}

const PILLARS = [
  {
    num: "01",
    id: "discover",
    title: "Discover & Direction",
    detail:
      "Map your technical strengths and curiosity to clear career tracks before committing months to the wrong path.",
  },
  {
    num: "02",
    id: "roadmap",
    title: "Split-Rail Execution Roadmap",
    detail:
      "Break broad semester goals into weekly milestones with 7-day completion tracking and live progress rings.",
  },
  {
    num: "03",
    id: "showcase",
    title: "Build & Showcase Gallery",
    detail:
      "Turn coursework and side projects into an interactive grid and list portfolio with instant tech stack previews.",
  },
  {
    num: "04",
    id: "agent",
    title: "Professional Identity & AI Career Agent",
    detail:
      "Export a formatted Career Profile PDF and consult an AI agent connected directly to your live tasks and projects.",
  },
];

export function AuthScreen({ onAuth, dark, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);

  function scrollToSection(id: string, focusEmail = false) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (focusEmail) {
      window.setTimeout(() => {
        emailInputRef.current?.focus();
      }, 350);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await request<{ token: string; user: User }>(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      setAuthToken(data.token);
      onAuth(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoWorkspace() {
    setError("");
    setDemoBusy(true);
    try {
      const data = await request<{ token: string; user: User }>("/auth/demo", {
        method: "POST",
      });
      setAuthToken(data.token);
      onAuth(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not launch demo workspace.");
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleGoogleAuth() {
    setError("");
    setGoogleBusy(true);
    try {
      const fbResult = await googleSignIn();
      if (!fbResult) {
        throw new Error("Google sign-in was cancelled.");
      }
      const idToken = await fbResult.user.getIdToken();
      const data = await request<{ token: string; user: User }>("/auth/firebase", {
        method: "POST",
        body: JSON.stringify({ idToken }),
      });
      setAuthToken(data.token);
      onAuth(data.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not sign in with Google.");
    } finally {
      setGoogleBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top Bar Contract: 3 zones (Wordmark — Nav Links — Primary Action) */}
      <header className="sticky top-0 z-30 border-b border-outline bg-surface/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto h-16 px-4 sm:px-8 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            CareerOS
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-ink-secondary"
          >
            <button
              type="button"
              onClick={() => scrollToSection("modules")}
              className="hover:text-ink hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Modules
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("workflow")}
              className="hover:text-ink hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Workflow
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("access")}
              className="hover:text-ink hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              AI Agent
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("access", true)}
              className="hover:text-ink hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Workspace
            </button>
          </nav>

          <button
            type="button"
            onClick={() => scrollToSection("access", true)}
            className="px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign in
          </button>
        </div>
      </header>

      {/* Template-Inspired Full-Bleed Editorial Hero */}
      <section
        id="top"
        className="relative isolate min-h-[560px] sm:min-h-[620px] flex items-center justify-center overflow-hidden bg-auth-hero px-4 sm:px-8 py-16 sm:py-24"
      >
        <img
          src="/assets/aistudio/Untitled_design_fefd9504.jpg"
          alt="Student working at a wooden desk with a laptop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#1A1510]/68 via-[#1E1812]/56 to-[#16110C]/88"
        />

        <div className="relative z-10 max-w-4xl mx-auto text-center text-white space-y-6">
          <div className="space-y-3">
            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[1.06] text-white">
              The Future
              <span className="block">
                of <span className="text-[#F6DF87]">Career Learning:</span>
              </span>
            </h1>
            <p className="text-base sm:text-2xl text-[#FAF8F5]/95 font-normal max-w-2xl mx-auto">
              How AI &amp; Connected Workflows Shape Your Student Growth
            </p>
          </div>

          {/* Template Double-Hairline Metadata Strip */}
          <div className="max-w-2xl mx-auto border-y border-white/45 py-3.5 px-3">
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2.5 text-xs sm:text-sm font-medium tracking-wide text-white/95">
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <CalendarDays size={15} className="text-[#F6DF87]" aria-hidden="true" />
                <span>8 Connected Modules</span>
              </span>
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <Target size={15} className="text-[#F6DF87]" aria-hidden="true" />
                <span>Live Roadmap &amp; Metrics</span>
              </span>
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <Sparkles size={15} className="text-[#F6DF87]" aria-hidden="true" />
                <span>Powered by CareerOS AI</span>
              </span>
            </div>
          </div>

          {/* Single Dominant Primary CTA + Interactive Quick Anchors */}
          <div className="pt-2 flex flex-col items-center gap-6">
            <button
              type="button"
              onClick={() => scrollToSection("modules")}
              className="inline-flex items-center gap-2 px-8 py-3.5 text-sm font-semibold rounded-lg bg-[#F6DF87] hover:bg-[#FBE8A0] text-[#1A1510] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6DF87]"
            >
              Learn More
              <ArrowRight size={16} />
            </button>

            <div className="flex items-center justify-center gap-5 text-white/85">
              <button
                type="button"
                aria-label="Explore Discover module"
                title="Discover & Direction"
                onClick={() => scrollToSection("modules")}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Compass size={18} />
              </button>
              <button
                type="button"
                aria-label="Explore Roadmap module"
                title="Split-Rail Roadmap"
                onClick={() => scrollToSection("modules")}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Target size={18} />
              </button>
              <button
                type="button"
                aria-label="Explore Build & Showcase module"
                title="Project Gallery"
                onClick={() => scrollToSection("workflow")}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <FolderKanban size={18} />
              </button>
              <button
                type="button"
                aria-label="Jump to CareerOS workspace access"
                title="Sign in or launch demo"
                onClick={() => scrollToSection("access", true)}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Sparkles size={18} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1: Asymmetric Editorial Modules Overview */}
      <section
        id="modules"
        className="max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-16 sm:py-20"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-semibold text-electric-text">
              Connected Career Operating System
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-ink leading-tight">
              Every step of your student journey in one place.
            </h2>
            <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
              Instead of scattering course notes, half-finished projects, and internship deadlines across separate spreadsheets, CareerOS links your roadmap, portfolio, PDF resume profile, and AI coach together.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDemoWorkspace}
                disabled={busy || demoBusy}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles size={15} />
                {demoBusy ? "Launching demo..." : "Launch interactive demo"}
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("access", true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-md border border-outline bg-surface hover:bg-surface-low text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Create account
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-divider border-y border-divider">
            {PILLARS.map((item) => (
              <div key={item.id} className="py-5 sm:py-6 flex items-start gap-5">
                <span className="font-mono text-sm font-semibold text-electric-text tabular-nums pt-0.5 shrink-0">
                  {item.num}.
                </span>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-semibold text-ink">
                    {item.title}
                  </h3>
                  <p className="text-sm text-ink-secondary leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 2: Mechanism-to-Outcome Workflow Strip */}
      <section
        id="workflow"
        className="border-y border-divider bg-surface-low/65"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-14">
          <div className="max-w-2xl mb-8 space-y-1.5">
            <p className="text-xs font-semibold text-electric-text">
              How everything connects
            </p>
            <h2 className="font-display text-2xl font-bold text-ink">
              From curiosity to documented readiness
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="rounded-lg border border-outline bg-surface p-5 space-y-2">
              <span className="font-mono text-xs font-semibold text-electric-text tabular-nums">
                Step 01
              </span>
              <h3 className="font-display text-base font-semibold text-ink">
                Assess &amp; Discover
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Generate tailored career tracks and immediately add skills to your roadmap.
              </p>
            </div>

            <div className="rounded-lg border border-outline bg-surface p-5 space-y-2">
              <span className="font-mono text-xs font-semibold text-electric-text tabular-nums">
                Step 02
              </span>
              <h3 className="font-display text-base font-semibold text-ink">
                Track Daily Momentum
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Monitor completion rings, 7-day execution charts, and split-rail milestones.
              </p>
            </div>

            <div className="rounded-lg border border-outline bg-surface p-5 space-y-2">
              <span className="font-mono text-xs font-semibold text-electric-text tabular-nums">
                Step 03
              </span>
              <h3 className="font-display text-base font-semibold text-ink">
                Showcase Real Proof
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Toggle between visual project cards and list views with live tech stack previews.
              </p>
            </div>

            <div className="rounded-lg border border-outline bg-surface p-5 space-y-2">
              <span className="font-mono text-xs font-semibold text-electric-text tabular-nums">
                Step 04
              </span>
              <h3 className="font-display text-base font-semibold text-ink">
                Export &amp; Interview
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Download a formatted Career Profile PDF and practice AI-tailored interviews.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Workspace Sign-In / Registration / Instant Demo */}
      <section
        id="access"
        className="max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-16 sm:py-20"
      >
        <div className="max-w-lg mx-auto rounded-lg border border-outline bg-surface p-7 sm:p-8">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-semibold text-electric-text mb-1">
                {mode === "login" ? "Welcome back" : "Create your workspace"}
              </p>
              <h2 className="font-display text-2xl font-bold text-ink">
                {mode === "login"
                  ? "Sign in to CareerOS"
                  : "Start your CareerOS account"}
              </h2>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              title={dark ? "Switch to light theme" : "Switch to dark theme"}
              aria-label="Toggle theme"
              className="p-2 rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink transition-colors cursor-pointer shrink-0"
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-sm font-medium text-ink-secondary mb-1.5">
                  Full name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Maya Lin"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-ink-secondary mb-1.5">
                Email address
              </label>
              <input
                ref={emailInputRef}
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink-secondary mb-1.5">
                Password
              </label>
              <input
                required
                minLength={6}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full px-3.5 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
              />
            </div>

            {error && (
              <div className="text-sm text-status-danger bg-status-danger-bg/70 border border-status-danger/30 rounded-md px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || demoBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy
                ? "Please wait..."
                : mode === "login"
                ? "Sign in"
                : "Create account"}
              <ArrowRight size={16} />
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-divider" />
            <span className="text-xs text-ink-muted">or continue with</span>
            <div className="h-px flex-1 bg-divider" />
          </div>

          <div className="space-y-3">
            <div className="flex justify-center">
              <GoogleSignInButton
                onClick={handleGoogleAuth}
                disabled={busy || demoBusy || googleBusy}
                label={googleBusy ? "Connecting Google..." : "Continue with Google"}
              />
            </div>

            <button
              type="button"
              onClick={handleDemoWorkspace}
              disabled={busy || demoBusy || googleBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-md border border-outline bg-surface-low hover:bg-surface-muted text-ink disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Sparkles size={15} className="text-electric-text" />
              {demoBusy
                ? "Setting up workspace..."
                : "Launch interactive student demo"}
            </button>
          </div>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            {mode === "login" ? "New to CareerOS?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setError("");
              }}
              className="font-semibold text-electric-text hover:underline cursor-pointer"
            >
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="mt-auto border-t border-divider bg-surface">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ink-muted">
          <div className="flex items-center gap-2 font-display font-semibold text-ink">
            <Layers size={15} className="text-electric-text" />
            <span>CareerOS</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => scrollToSection("modules")}
              className="hover:text-ink transition-colors cursor-pointer"
            >
              Modules
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("workflow")}
              className="hover:text-ink transition-colors cursor-pointer"
            >
              Workflow
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("access", true)}
              className="hover:text-ink transition-colors cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
