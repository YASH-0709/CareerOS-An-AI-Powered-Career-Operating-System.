import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Compass,
  Eye,
  EyeOff,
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
      "Map your technical strengths and curiosity to clear career tracks and model growth timelines before committing months.",
    previewLabel: "Career Path Simulator",
    previewSummary: "Compare SWE, Applied AI, or Product tracks across 3–12 months.",
    previewStat: "78% Projected Readiness · Month 6",
  },
  {
    num: "02",
    id: "roadmap",
    title: "Split-Rail Execution Roadmap",
    detail:
      "Break broad semester goals into weekly milestones with 7-day completion tracking and live progress rings.",
    previewLabel: "Weekly Cadence Rail",
    previewSummary: "Switch between Light (3h), Balanced (6h), and Sprint (10h) pacing.",
    previewStat: "10 Weeks · Dynamic ETA",
  },
  {
    num: "03",
    id: "showcase",
    title: "Build & Showcase Gallery",
    detail:
      "Turn coursework and side projects into an interactive portfolio with instant tech stack previews and skill proof links.",
    previewLabel: "Portfolio Proof Matrix",
    previewSummary: "Attach live GitHub repos and certifications directly to individual skills.",
    previewStat: "Grid & List Views",
  },
  {
    num: "04",
    id: "agent",
    title: "Professional Identity & AI Coach",
    detail:
      "Export a styled Career Profile PDF and consult an AI agent, voice mock interviewer, and 3D Observatory connected to your live workspace.",
    previewLabel: "Career PDF & AI Studio",
    previewSummary: "Generate A4/Letter resumes with clickable evidence and live voice feedback.",
    previewStat: "Connected Workspace",
  },
];

export function AuthScreen({ onAuth, dark, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [activePillar, setActivePillar] = useState<string>(PILLARS[0].id);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = heroCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = 0;
    let height = 0;

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || 1200;
      height = canvas.clientHeight || 600;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawContours(t: number) {
      if (!ctx || width === 0 || height === 0) return;
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 1;
      const lines = 7;
      for (let i = 0; i < lines; i++) {
        const yBase = height * (0.2 + (i / lines) * 0.72);
        const alpha = 0.06 + (i % 3) * 0.025;
        ctx.strokeStyle = `rgba(246, 223, 135, ${alpha})`;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 24) {
          const wave1 = Math.sin(x * 0.004 + t * 0.35 + i * 0.75) * 18;
          const wave2 = Math.cos(x * 0.008 - t * 0.22 + i * 1.1) * 10;
          const y = yBase + wave1 + wave2;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    resize();
    window.addEventListener("resize", resize);

    if (reduced) {
      drawContours(0);
      return () => {
        window.removeEventListener("resize", resize);
      };
    }

    let start = performance.now();
    function frame(now: number) {
      const elapsed = (now - start) / 1000;
      drawContours(elapsed);
      rafId = requestAnimationFrame(frame);
    }
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  function scrollToSection(id: string, focusEmail = false) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (focusEmail) {
      window.setTimeout(() => {
        emailInputRef.current?.focus();
      }, 320);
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

  const selectedPillar =
    PILLARS.find((p) => p.id === activePillar) || PILLARS[0];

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

      {/* Editorial Hero with Subtle Contour Terrain Canvas */}
      <section
        id="top"
        className="relative isolate min-h-[540px] sm:min-h-[600px] flex items-center justify-center overflow-hidden bg-auth-hero px-4 sm:px-8 py-16 sm:py-24"
      >
        <img
          src="/assets/aistudio/Untitled_design_fefd9504.jpg"
          alt="Student working at a wooden desk with a laptop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#1A1510]/72 via-[#1E1812]/62 to-[#16110C]/90"
        />
        <canvas
          ref={heroCanvasRef}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full pointer-events-none"
        />

        <div className="relative z-10 max-w-4xl mx-auto text-center text-white space-y-6">
          <div className="space-y-3">
            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[1.06] text-white">
              The Future
              <span className="block">
                of <span className="text-[#F6DF87]">Career Learning</span>
              </span>
            </h1>
            <p className="text-base sm:text-2xl text-[#FAF8F5]/95 font-normal max-w-2xl mx-auto">
              How AI &amp; Connected Workflows Shape Your Student Growth
            </p>
          </div>

          <div className="max-w-2xl mx-auto border-y border-white/40 py-3.5 px-3">
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2.5 text-xs sm:text-sm font-medium tracking-wide text-white/95">
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <CalendarDays size={15} className="text-[#F6DF87]" aria-hidden="true" />
                <span>Connected Career Modules</span>
              </span>
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <Target size={15} className="text-[#F6DF87]" aria-hidden="true" />
                <span>Live Roadmap &amp; Metrics</span>
              </span>
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <Sparkles size={15} className="text-[#F6DF87]" aria-hidden="true" />
                <span>Voice, PDF &amp; 3D Studio</span>
              </span>
            </div>
          </div>

          <div className="pt-2 flex flex-col items-center gap-5">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleDemoWorkspace}
                disabled={busy || demoBusy}
                className="inline-flex items-center gap-2 px-7 py-3 text-sm font-semibold rounded-lg bg-[#F6DF87] hover:bg-[#FBE8A0] text-[#1A1510] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {demoBusy ? "Launching demo..." : "Launch interactive demo"}
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("modules")}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg border border-white/35 bg-white/10 hover:bg-white/20 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore modules
              </button>
            </div>

            <div className="flex items-center justify-center gap-5 text-white/85">
              <button
                type="button"
                aria-label="Explore Discover module"
                title="Discover & Direction"
                onClick={() => {
                  setActivePillar("discover");
                  scrollToSection("modules");
                }}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Compass size={18} />
              </button>
              <button
                type="button"
                aria-label="Explore Roadmap module"
                title="Split-Rail Roadmap"
                onClick={() => {
                  setActivePillar("roadmap");
                  scrollToSection("modules");
                }}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Target size={18} />
              </button>
              <button
                type="button"
                aria-label="Explore Build & Showcase module"
                title="Project Gallery"
                onClick={() => {
                  setActivePillar("showcase");
                  scrollToSection("modules");
                }}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <FolderKanban size={18} />
              </button>
              <button
                type="button"
                aria-label="Jump to CareerOS workspace access"
                title="Sign in or create account"
                onClick={() => scrollToSection("access", true)}
                className="p-2 rounded-md hover:text-[#F6DF87] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Sparkles size={18} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1: Interactive Asymmetric Editorial Modules Overview */}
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

            {/* Interactive Selected Pillar Preview */}
            <div className="rounded-lg border border-outline bg-surface p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono font-semibold text-electric-text tabular-nums">
                  {selectedPillar.num} · {selectedPillar.previewLabel}
                </span>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                  {selectedPillar.previewStat}
                </span>
              </div>
              <p className="text-sm font-medium text-ink leading-relaxed">
                {selectedPillar.previewSummary}
              </p>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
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
                onClick={() => {
                  setMode("register");
                  scrollToSection("access", true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-md border border-outline bg-surface hover:bg-surface-low text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Create account
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-divider border-y border-divider">
            {PILLARS.map((item) => {
              const isSelected = activePillar === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePillar(item.id)}
                  className={`w-full text-left py-5 sm:py-6 px-3 -mx-3 rounded-md flex items-start gap-5 transition-colors cursor-pointer ${
                    isSelected ? "bg-surface-low/80" : "hover:bg-surface-low/45"
                  }`}
                >
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums pt-0.5 shrink-0 ${
                      isSelected ? "text-electric-text" : "text-ink-muted"
                    }`}
                  >
                    {item.num}.
                  </span>
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-semibold text-ink">
                        {item.title}
                      </h3>
                      <ArrowRight
                        size={15}
                        className={`shrink-0 transition-transform ${
                          isSelected
                            ? "text-electric-text translate-x-0.5"
                            : "text-ink-muted"
                        }`}
                      />
                    </div>
                    <p className="text-sm text-ink-secondary leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </button>
              );
            })}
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
                Assess &amp; Simulate
              </h3>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Model career trajectories, spot priority skill gaps, and generate tailored milestones.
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
                Attach live project artifacts and certifications directly to individual profile skills.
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
                Download a styled Career Profile PDF and practice AI voice &amp; rubric interviews.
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
        <div className="max-w-lg mx-auto rounded-lg border border-outline bg-surface p-7 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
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

          {/* Segmented Mode Selector */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-low border border-outline"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === "login"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === "register"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              Create account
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
              <div className="relative">
                <input
                  required
                  minLength={6}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-md bg-canvas border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="text-sm text-status-danger bg-status-danger-bg/70 border border-status-danger/30 rounded-md px-3.5 py-2.5"
              >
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

          <div className="flex items-center gap-3">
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
