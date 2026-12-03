import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  Check,
  GitCompareArrows,
  Layers,
  Plus,
  SlidersHorizontal,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  LearningItem,
  ModuleId,
  Profile,
  Project,
  ResourceType,
} from "../types";

export interface SimulationPathSpec {
  id: string;
  name: string;
  roleTitle: string;
  summary: string;
  difficultyWeight: number; // 1.0 baseline, >1 steeper curve
  requiredSkills: Array<{
    name: string;
    aliases: string[];
    benchmark: number;
  }>;
}

export const SIMULATION_PATHS: SimulationPathSpec[] = [
  {
    id: "swe_fullstack",
    name: "Software & Full-Stack Engineering",
    roleTitle: "Full-Stack / Platform SWE",
    summary:
      "End-to-end web systems, backend APIs, relational data modeling, and automated testing.",
    difficultyWeight: 1.0,
    requiredSkills: [
      { name: "TypeScript / JS", aliases: ["typescript", "javascript", "js", "ts", "programming"], benchmark: 82 },
      { name: "React & UI Systems", aliases: ["react", "next", "frontend", "css", "html", "ui"], benchmark: 80 },
      { name: "APIs & Backend", aliases: ["node", "express", "api", "rest", "backend", "python", "java", "go"], benchmark: 80 },
      { name: "SQL & Databases", aliases: ["sql", "postgres", "sqlite", "database", "db", "firestore"], benchmark: 76 },
      { name: "System Design & Git", aliases: ["system design", "git", "version control", "docker", "testing"], benchmark: 74 },
    ],
  },
  {
    id: "data_ai",
    name: "Data Science & Applied AI",
    roleTitle: "ML / Applied AI Engineer",
    summary:
      "Statistical modeling, LLM/ML pipelines, SQL analytics, and reproducible evaluation.",
    difficultyWeight: 1.12,
    requiredSkills: [
      { name: "Python", aliases: ["python", "pandas", "numpy"], benchmark: 85 },
      { name: "SQL & Data Modeling", aliases: ["sql", "database", "analytics", "bigquery"], benchmark: 78 },
      { name: "Machine Learning", aliases: ["machine learning", "ml", "deep learning", "pytorch", "scikit", "ai"], benchmark: 82 },
      { name: "Statistics & Evaluation", aliases: ["statistics", "probability", "math", "experimentation", "eval"], benchmark: 78 },
      { name: "Data Visualization", aliases: ["visualization", "recharts", "matplotlib", "tableau", "d3"], benchmark: 74 },
    ],
  },
  {
    id: "product_design",
    name: "Product Engineering & UX Design",
    roleTitle: "Product Engineer / PM",
    summary:
      "User research, rapid prototyping, usability iteration, and shipping measurable product loops.",
    difficultyWeight: 0.94,
    requiredSkills: [
      { name: "User Research & Empathy", aliases: ["user empathy", "research", "ux", "interviews"], benchmark: 82 },
      { name: "Prototyping & Figma", aliases: ["prototyping", "figma", "design", "wireframe", "ui"], benchmark: 80 },
      { name: "Product Strategy", aliases: ["product strategy", "strategy", "roadmap", "pm"], benchmark: 78 },
      { name: "Frontend Implementation", aliases: ["react", "css", "tailwind", "typescript", "html"], benchmark: 74 },
      { name: "Product Analytics", aliases: ["analytics", "metrics", "a/b", "sql"], benchmark: 74 },
    ],
  },
  {
    id: "cloud_devops",
    name: "Cloud & Infrastructure Engineering",
    roleTitle: "Cloud / SRE Engineer",
    summary:
      "Linux systems, container orchestration, CI/CD reliability, observability, and cloud security.",
    difficultyWeight: 1.15,
    requiredSkills: [
      { name: "Linux & Networking", aliases: ["linux", "bash", "networking", "os", "systems"], benchmark: 82 },
      { name: "Containers & Docker", aliases: ["docker", "kubernetes", "containers", "cloud"], benchmark: 80 },
      { name: "Cloud Platforms (GCP/AWS)", aliases: ["gcp", "aws", "azure", "cloud", "firebase", "cloud sql"], benchmark: 80 },
      { name: "CI/CD & Automation", aliases: ["ci/cd", "github", "terraform", "automation", "git"], benchmark: 78 },
      { name: "Scripting & APIs", aliases: ["python", "go", "node", "typescript", "api"], benchmark: 75 },
    ],
  },
  {
    id: "embedded_systems",
    name: "Core & Embedded Systems",
    roleTitle: "Embedded / Robotics Engineer",
    summary:
      "Low-level firmware, real-time control loops, hardware interfaces, and deterministic systems.",
    difficultyWeight: 1.18,
    requiredSkills: [
      { name: "C / C++", aliases: ["c", "c++", "cpp", "rust", "firmware"], benchmark: 86 },
      { name: "Embedded & Microcontrollers", aliases: ["embedded", "rtos", "arduino", "stm32", "hardware"], benchmark: 82 },
      { name: "Digital & Control Systems", aliases: ["control", "physics", "signals", "robotics", "systems thinking"], benchmark: 78 },
      { name: "Debugging & Testing", aliases: ["debugging", "testing", "oscilloscope", "git"], benchmark: 76 },
      { name: "Python Tooling", aliases: ["python", "simulation", "scripting"], benchmark: 72 },
    ],
  },
  {
    id: "strategy_ventures",
    name: "Business Strategy & Ventures",
    roleTitle: "Strategy & Growth Analyst",
    summary:
      "Market sizing, financial & funnel analytics, clear stakeholder storytelling, and execution.",
    difficultyWeight: 0.9,
    requiredSkills: [
      { name: "Market & Growth Analytics", aliases: ["analytics", "excel", "sheets", "sql", "finance"], benchmark: 82 },
      { name: "Executive Communication", aliases: ["communication", "writing", "presentations", "slides"], benchmark: 84 },
      { name: "Product & Go-to-Market", aliases: ["strategy", "marketing", "product", "growth"], benchmark: 80 },
      { name: "Execution & Operations", aliases: ["execution", "operations", "project management", "leadership"], benchmark: 80 },
      { name: "Experimentation & Research", aliases: ["research", "experimentation", "user empathy"], benchmark: 75 },
    ],
  },
];

type GoalTierId = "internship" | "fulltime" | "specialist";

const GOAL_TIERS: Record<
  GoalTierId,
  { label: string; threshold: number; detail: string }
> = {
  internship: {
    label: "Internship Ready",
    threshold: 72,
    detail: "Strong portfolio foundation & interview fluency",
  },
  fulltime: {
    label: "Full-Time Role Ready",
    threshold: 85,
    detail: "Production depth across core stack & architecture",
  },
  specialist: {
    label: "Specialist Track",
    threshold: 94,
    detail: "Deep domain authority & verifiable impact",
  },
};

interface SkillMatchResult {
  skillName: string;
  currentLevel: number;
  targetLevel: number;
  gap: number;
  matchedFrom: "Profile" | "Workspace" | "Gap";
  estimatedWeeks: number;
}

interface TimelinePoint {
  month: number;
  label: string;
  primaryReadiness: number;
  compareReadiness?: number;
  phaseLabel: string;
}

interface PathSimulationSummary {
  path: SimulationPathSpec;
  currentReadiness: number;
  endReadiness: number;
  monthsToGoal: number | null; // null if not reached within horizon
  alreadyReady: boolean;
  skillsBreakdown: SkillMatchResult[];
  topGaps: SkillMatchResult[];
  timeline: TimelinePoint[];
}

interface CareerPathSimulatorProps {
  profile: Profile;
  projects: Project[];
  learning: LearningItem[];
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
  onNavigate: (page: ModuleId) => void;
}

function matchSkillLevel(
  req: { name: string; aliases: string[]; benchmark: number },
  profile: Profile,
  projects: Project[],
  learning: LearningItem[]
): { level: number; source: "Profile" | "Workspace" | "Gap" } {
  const userSkills = profile.skills || [];
  const profMap = profile.skillProficiencies || {};
  const haystackKeywords = [req.name.toLowerCase(), ...req.aliases.map((a) => a.toLowerCase())];

  let bestProfileScore = 0;
  for (const userSkill of userSkills) {
    const low = userSkill.toLowerCase().trim();
    if (!low) continue;
    const matches = haystackKeywords.some(
      (kw) => low === kw || low.includes(kw) || kw.includes(low)
    );
    if (matches) {
      const explicit = profMap[userSkill];
      const val =
        typeof explicit === "number" && Number.isFinite(explicit)
          ? Math.min(100, Math.max(10, Math.round(explicit)))
          : 60;
      if (val > bestProfileScore) bestProfileScore = val;
    }
  }

  // Proof-of-work bonus from saved projects & coursework
  const projectText = projects
    .map((p) => `${p.title} ${p.tech_stack} ${p.description}`)
    .join(" ")
    .toLowerCase();
  const learningText = learning.map((l) => l.title).join(" ").toLowerCase();

  const inProjects = haystackKeywords.some((kw) => projectText.includes(kw));
  const inLearning = haystackKeywords.some((kw) => learningText.includes(kw));

  if (bestProfileScore > 0) {
    const bonus = inProjects ? 5 : 0;
    return {
      level: Math.min(98, bestProfileScore + bonus),
      source: "Profile",
    };
  }

  if (inProjects || inLearning) {
    return {
      level: inProjects ? 48 : 38,
      source: "Workspace",
    };
  }

  return {
    level: 20,
    source: "Gap",
  };
}

function simulatePath(
  path: SimulationPathSpec,
  profile: Profile,
  projects: Project[],
  learning: LearningItem[],
  weeklyHours: number,
  horizonMonths: number,
  goalThreshold: number
): PathSimulationSummary {
  const avgCourseProgress =
    learning.length > 0
      ? learning.reduce((sum, l) => sum + (Number(l.progress) || 0), 0) / learning.length
      : 0;
  const projectMomentumBoost = Math.min(0.22, projects.length * 0.045);
  const learningMomentumBoost = Math.min(0.15, (avgCourseProgress / 100) * 0.15);

  const skillsBreakdown: SkillMatchResult[] = path.requiredSkills.map((req) => {
    const matched = matchSkillLevel(req, profile, projects, learning);
    const gap = Math.max(0, req.benchmark - matched.level);
    // Hours needed per skill point scales with difficulty & weekly pace
    const effectiveRatePerWeek =
      (weeklyHours / 10) *
      (4.2 / path.difficultyWeight) *
      (1 + projectMomentumBoost + learningMomentumBoost);
    const estimatedWeeks =
      gap === 0 ? 0 : Math.max(1, Math.ceil(gap / Math.max(1.5, effectiveRatePerWeek * 0.6)));
    return {
      skillName: req.name,
      currentLevel: matched.level,
      targetLevel: req.benchmark,
      gap,
      matchedFrom: matched.source,
      estimatedWeeks,
    };
  });

  const currentReadiness = Math.round(
    skillsBreakdown.reduce((sum, s) => sum + s.currentLevel, 0) /
      Math.max(1, skillsBreakdown.length)
  );

  // Monthly exponential approach toward ceiling (97%) driven by weekly study velocity
  const monthlyRate =
    ((weeklyHours / 12) * 0.24 * (1 + projectMomentumBoost + learningMomentumBoost)) /
    path.difficultyWeight;

  const ceiling = 97;
  const timeline: TimelinePoint[] = [];
  let monthsToGoal: number | null = null;
  const alreadyReady = currentReadiness >= goalThreshold;

  for (let m = 0; m <= horizonMonths; m++) {
    const progressFactor = 1 - Math.exp(-monthlyRate * m);
    const readiness = Math.min(
      ceiling,
      Math.round(currentReadiness + (ceiling - currentReadiness) * progressFactor)
    );

    if (monthsToGoal === null && !alreadyReady && readiness >= goalThreshold) {
      // Interpolate fractional month between m-1 and m
      const prevReadiness = timeline[m - 1]?.primaryReadiness ?? currentReadiness;
      const delta = Math.max(1, readiness - prevReadiness);
      const frac = Math.max(0, Math.min(1, (goalThreshold - prevReadiness) / delta));
      monthsToGoal = Number(((m - 1) + frac).toFixed(1));
    }

    const phaseLabel =
      m === 0
        ? "Current Baseline"
        : m <= Math.ceil(horizonMonths * 0.33)
        ? "Phase 1 · Close Core Gaps"
        : m <= Math.ceil(horizonMonths * 0.68)
        ? "Phase 2 · Build Proof Projects"
        : "Phase 3 · Polish & Interviews";

    timeline.push({
      month: m,
      label: m === 0 ? "Now" : `Mo ${m}`,
      primaryReadiness: readiness,
      phaseLabel,
    });
  }

  const topGaps = [...skillsBreakdown]
    .filter((s) => s.gap > 0)
    .sort((a, b) => b.gap - a.gap);

  return {
    path,
    currentReadiness,
    endReadiness: timeline[timeline.length - 1]?.primaryReadiness ?? currentReadiness,
    monthsToGoal: alreadyReady ? 0 : monthsToGoal,
    alreadyReady,
    skillsBreakdown,
    topGaps,
    timeline,
  };
}

interface SimTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: TimelinePoint }>;
  primaryLabel: string;
  compareLabel?: string;
}

function SimulationTooltip({
  active,
  payload,
  primaryLabel,
  compareLabel,
}: SimTooltipProps) {
  if (!active || !payload?.length || !payload[0]?.payload) return null;
  const pt = payload[0].payload;
  return (
    <div
      className="rounded-md border px-3 py-2 text-xs shadow-md max-w-[240px]"
      style={{
        backgroundColor: "var(--chart-tooltip-bg)",
        borderColor: "var(--chart-tooltip-border)",
        color: "var(--chart-tooltip-text)",
      }}
    >
      <p className="font-semibold">
        {pt.month === 0 ? "Current Baseline" : `Month ${pt.month}`}
      </p>
      <p className="opacity-75 text-[11px]">{pt.phaseLabel}</p>
      <div className="mt-1.5 space-y-0.5 tabular-nums">
        <p>
          {primaryLabel}: <span className="font-semibold">{pt.primaryReadiness}%</span>
        </p>
        {typeof pt.compareReadiness === "number" && compareLabel && (
          <p className="opacity-85">
            {compareLabel}: <span className="font-semibold">{pt.compareReadiness}%</span>
          </p>
        )}
      </div>
    </div>
  );
}

export function CareerPathSimulator({
  profile,
  projects,
  learning,
  onQuickAdd,
  onNavigate,
}: CareerPathSimulatorProps) {
  const [selectedPathId, setSelectedPathId] = useState<string>("swe_fullstack");
  const [comparePathId, setComparePathId] = useState<string>("data_ai");
  const [goalTier, setGoalTier] = useState<GoalTierId>("fulltime");
  const [weeklyHours, setWeeklyHours] = useState<number>(10);
  const [horizonMonths, setHorizonMonths] = useState<number>(6);
  const [customGoalTitle, setCustomGoalTitle] = useState<string>("");
  const [customSkillsInput, setCustomSkillsInput] = useState<string>("");
  const [addingRoadmap, setAddingRoadmap] = useState<boolean>(false);
  const [roadmapAddedKey, setRoadmapAddedKey] = useState<string>("");

  const customPathSpec = useMemo<SimulationPathSpec | null>(() => {
    const parsedSkills = customSkillsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    if (selectedPathId !== "custom") return null;
    const effectiveSkills =
      parsedSkills.length > 0
        ? parsedSkills
        : ["Core Domain Execution", "Applied Architecture", "Portfolio Proof"];
    return {
      id: "custom",
      name: customGoalTitle.trim() || "Custom Career Goal",
      roleTitle: customGoalTitle.trim() || "Custom Target Role",
      summary: "Personalized path modeled directly from your custom target competencies.",
      difficultyWeight: 1.0,
      requiredSkills: effectiveSkills.map((skill) => ({
        name: skill,
        aliases: [skill.toLowerCase()],
        benchmark: 80,
      })),
    };
  }, [selectedPathId, customGoalTitle, customSkillsInput]);

  const primaryPathSpec =
    selectedPathId === "custom" && customPathSpec
      ? customPathSpec
      : SIMULATION_PATHS.find((p) => p.id === selectedPathId) || SIMULATION_PATHS[0];

  const comparePathSpec =
    comparePathId && comparePathId !== "none" && comparePathId !== selectedPathId
      ? SIMULATION_PATHS.find((p) => p.id === comparePathId) || null
      : null;

  const targetThreshold = GOAL_TIERS[goalTier].threshold;

  const primarySim = useMemo(
    () =>
      simulatePath(
        primaryPathSpec,
        profile,
        projects,
        learning,
        weeklyHours,
        horizonMonths,
        targetThreshold
      ),
    [primaryPathSpec, profile, projects, learning, weeklyHours, horizonMonths, targetThreshold]
  );

  const compareSim = useMemo(
    () =>
      comparePathSpec
        ? simulatePath(
            comparePathSpec,
            profile,
            projects,
            learning,
            weeklyHours,
            horizonMonths,
            targetThreshold
          )
        : null,
    [comparePathSpec, profile, projects, learning, weeklyHours, horizonMonths, targetThreshold]
  );

  const mergedTimeline = useMemo<TimelinePoint[]>(() => {
    return primarySim.timeline.map((pt, idx) => ({
      ...pt,
      compareReadiness: compareSim?.timeline[idx]?.primaryReadiness,
    }));
  }, [primarySim, compareSim]);

  const predictedMilestones = useMemo(() => {
    const gaps = primarySim.topGaps;
    const firstFocus = gaps[0]?.skillName || primaryPathSpec.requiredSkills[0]?.name;
    const secondFocus = gaps[1]?.skillName || primaryPathSpec.requiredSkills[1]?.name;
    const p1End = Math.max(1, Math.round(horizonMonths * 0.35));
    const p2End = Math.max(p1End + 1, Math.round(horizonMonths * 0.72));

    return [
      {
        window: `Months 0–${p1End}`,
        title: gaps.length > 0 ? `Close priority gap: ${firstFocus}` : "Deepen flagship fundamentals",
        detail:
          gaps.length > 0
            ? `Dedicate ~${Math.round(weeklyHours * 0.65)} hrs/wk to bring ${firstFocus} from ${gaps[0].currentLevel}% toward ${gaps[0].targetLevel}%.`
            : "Consolidate core competencies with focused architecture drills.",
      },
      {
        window: `Months ${p1End}–${p2End}`,
        title: secondFocus ? `Build applied proof in ${secondFocus}` : "Ship portfolio capstone",
        detail: `Turn ${secondFocus || primaryPathSpec.roleTitle} concepts into a verified Build & Showcase artifact linked on your profile.`,
      },
      {
        window: `Months ${p2End}–${horizonMonths}`,
        title: `Target ${GOAL_TIERS[goalTier].label} (${targetThreshold}%)`,
        detail: `Run mock technical interviews in AI Voice Lab and export updated resume evidence for ${primaryPathSpec.roleTitle} roles.`,
      },
    ];
  }, [primarySim, primaryPathSpec, horizonMonths, weeklyHours, goalTier, targetThreshold]);

  async function handleSaveGapMilestones() {
    if (addingRoadmap) return;
    setAddingRoadmap(true);
    try {
      const itemsToAdd =
        primarySim.topGaps.length > 0
          ? primarySim.topGaps.slice(0, 3)
          : primarySim.skillsBreakdown.slice(0, 2);

      for (const gap of itemsToAdd) {
        const due = new Date();
        due.setDate(due.getDate() + Math.max(7, gap.estimatedWeeks * 7));
        await onQuickAdd("tasks", {
          title: `${primaryPathSpec.roleTitle}: Level up ${gap.skillName} (${gap.currentLevel}% -> ${gap.targetLevel}%)`,
          category: "Upskilling",
          status: "Pending",
          due_date: due.toISOString().slice(0, 10),
        });
      }
      setRoadmapAddedKey(`${primaryPathSpec.id}-${goalTier}-${weeklyHours}`);
    } finally {
      setAddingRoadmap(false);
    }
  }

  const currentAddKey = `${primaryPathSpec.id}-${goalTier}-${weeklyHours}`;
  const roadmapSaved = roadmapAddedKey === currentAddKey;

  return (
    <section className="rounded-lg border border-outline bg-surface p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-divider">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-md bg-electric-soft text-electric-text flex items-center justify-center shrink-0 mt-0.5">
            <TrendingUp size={18} />
          </div>
          <div>
            <h3 className="font-display text-lg font-semibold text-ink">
              Career path &amp; growth timeline simulator
            </h3>
            <p className="text-sm text-ink-secondary mt-0.5">
              Model different career trajectories from your current {profile.skills.length} skills,{" "}
              {projects.length} projects, and {learning.length} courses to forecast readiness timelines.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveGapMilestones}
          disabled={addingRoadmap || roadmapSaved}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {roadmapSaved ? <Check size={14} /> : <Plus size={14} />}
          {roadmapSaved
            ? "Milestones added to Roadmap"
            : addingRoadmap
            ? "Adding to Roadmap..."
            : "Add gap milestones to Roadmap"}
        </button>
      </div>

      {/* Simulation Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 rounded-md border border-outline bg-surface-low p-4">
        <div>
          <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
            Primary career path
          </label>
          <select
            value={selectedPathId}
            onChange={(e) => setSelectedPathId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          >
            {SIMULATION_PATHS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            <option value="custom">Custom Path &amp; Skills...</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
            <span className="inline-flex items-center gap-1">
              <GitCompareArrows size={12} />
              Compare against path
            </span>
          </label>
          <select
            value={comparePathId}
            onChange={(e) => setComparePathId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          >
            <option value="none">No comparison line</option>
            {SIMULATION_PATHS.filter((p) => p.id !== selectedPathId).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
            <span className="inline-flex items-center gap-1">
              <Target size={12} />
              Target readiness goal
            </span>
          </label>
          <select
            value={goalTier}
            onChange={(e) => setGoalTier(e.target.value as GoalTierId)}
            className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
          >
            {(Object.keys(GOAL_TIERS) as GoalTierId[]).map((tid) => (
              <option key={tid} value={tid}>
                {GOAL_TIERS[tid].label} ({GOAL_TIERS[tid].threshold}%)
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-ink-secondary inline-flex items-center gap-1">
              <SlidersHorizontal size={12} />
              Weekly pace
            </span>
            <span className="font-mono font-semibold text-electric-text tabular-nums">
              {weeklyHours} hrs/wk · {horizonMonths} mo
            </span>
          </div>
          <input
            type="range"
            min={4}
            max={25}
            step={1}
            value={weeklyHours}
            aria-label="Weekly study and build hours"
            onChange={(e) => setWeeklyHours(Number(e.target.value))}
            className="w-full h-1.5 accent-ocean cursor-pointer"
          />
          <div className="flex items-center justify-between gap-1">
            {[3, 6, 9, 12].map((mo) => (
              <button
                key={mo}
                type="button"
                onClick={() => setHorizonMonths(mo)}
                className={`flex-1 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                  horizonMonths === mo
                    ? "border-ocean bg-electric-soft text-electric-text"
                    : "border-outline bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                {mo}m
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Custom Goal Inputs */}
      {selectedPathId === "custom" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-md border border-outline bg-surface-low p-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
              Target role or goal title
            </label>
            <input
              value={customGoalTitle}
              onChange={(e) => setCustomGoalTitle(e.target.value)}
              placeholder="e.g. AI Infrastructure Engineer"
              className="w-full px-3 py-1.5 text-xs rounded-md bg-surface border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
              Required skills (comma separated)
            </label>
            <input
              value={customSkillsInput}
              onChange={(e) => setCustomSkillsInput(e.target.value)}
              placeholder="Python, Distributed Systems, Kubernetes, SQL"
              className="w-full px-3 py-1.5 text-xs rounded-md bg-surface border border-outline text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
            />
          </div>
        </div>
      )}

      {/* Key Forecast Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-md border border-outline bg-surface-low p-4">
          <p className="text-xs font-medium text-ink-muted">Baseline skill match</p>
          <p className="font-display text-2xl font-bold text-ink mt-1 tabular-nums">
            {primarySim.currentReadiness}%
          </p>
          <p className="text-xs text-ink-secondary mt-1">
            Across {primaryPathSpec.requiredSkills.length} target competencies
          </p>
        </div>

        <div className="rounded-md border border-outline bg-surface-low p-4">
          <p className="text-xs font-medium text-ink-muted">
            Predicted time to {GOAL_TIERS[goalTier].label}
          </p>
          <p className="font-display text-2xl font-bold text-electric-text mt-1 tabular-nums">
            {primarySim.alreadyReady
              ? "Ready now"
              : primarySim.monthsToGoal !== null
              ? `~${primarySim.monthsToGoal} months`
              : `>${horizonMonths} months`}
          </p>
          <p className="text-xs text-ink-secondary mt-1">
            {primarySim.alreadyReady
              ? `Exceeds ${targetThreshold}% goal benchmark`
              : primarySim.monthsToGoal !== null
              ? `At ${weeklyHours} hrs/week pace`
              : "Increase weekly pace or extend horizon to 9–12m"}
          </p>
        </div>

        <div className="rounded-md border border-outline bg-surface-low p-4">
          <p className="text-xs font-medium text-ink-muted">
            Projected readiness at month {horizonMonths}
          </p>
          <p className="font-display text-2xl font-bold text-ink mt-1 tabular-nums">
            {primarySim.endReadiness}%{" "}
            <span className="text-sm font-sans font-semibold text-status-ok">
              (+{Math.max(0, primarySim.endReadiness - primarySim.currentReadiness)}%)
            </span>
          </p>
          <p className="text-xs text-ink-secondary mt-1">
            {primarySim.topGaps.length > 0
              ? `Top gap: ${primarySim.topGaps[0].skillName}`
              : "All benchmark targets satisfied"}
          </p>
        </div>
      </div>

      {/* Predicted Timeline Chart + Skill Gap Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Recharts Timeline Trajectory */}
        <div className="lg:col-span-7 rounded-md border border-outline bg-surface-low p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-sm font-semibold text-ink">
                Predicted readiness trajectory
              </h4>
              <p className="text-xs text-ink-muted">
                {primaryPathSpec.roleTitle}
                {compareSim ? ` vs. ${compareSim.path.roleTitle}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2 w-4 rounded-xs"
                  style={{ backgroundColor: "var(--color-brand)" }}
                />
                {primaryPathSpec.roleTitle}
              </span>
              {compareSim && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-4 border-t-2 border-dashed"
                    style={{ borderColor: "var(--color-accent)" }}
                  />
                  {compareSim.path.roleTitle}
                </span>
              )}
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={mergedTimeline}
                margin={{ top: 10, right: 16, left: -16, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-divider)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                  axisLine={{ stroke: "var(--border-subtle)" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fill: "var(--chart-axis)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <SimulationTooltip
                      primaryLabel={primaryPathSpec.roleTitle}
                      compareLabel={compareSim?.path.roleTitle}
                    />
                  }
                />
                <ReferenceLine
                  y={targetThreshold}
                  stroke="var(--color-success)"
                  strokeDasharray="4 4"
                  label={{
                    value: `${GOAL_TIERS[goalTier].label} (${targetThreshold}%)`,
                    position: "insideTopRight",
                    fill: "var(--color-success)",
                    fontSize: 10,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="primaryReadiness"
                  stroke="var(--color-brand)"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: "var(--color-brand)" }}
                  activeDot={{ r: 5 }}
                />
                {compareSim && (
                  <Line
                    type="monotone"
                    dataKey="compareReadiness"
                    stroke="var(--color-accent)"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 2.5, fill: "var(--color-accent)" }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Competency Gap Breakdown */}
        <div className="lg:col-span-5 rounded-md border border-outline bg-surface-low p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-sm font-semibold text-ink inline-flex items-center gap-1.5">
              <Layers size={14} className="text-electric-text" />
              Skill gap breakdown
            </h4>
            <button
              type="button"
              onClick={() => onNavigate("Professional Identity")}
              className="text-[11px] font-semibold text-electric-text hover:underline cursor-pointer"
            >
              Adjust skill levels
            </button>
          </div>

          <div className="space-y-3">
            {primarySim.skillsBreakdown.map((item) => (
              <div key={item.skillName} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-ink truncate">
                    {item.skillName}
                  </span>
                  <span className="font-mono text-[11px] text-ink-secondary tabular-nums shrink-0">
                    {item.currentLevel}% / {item.targetLevel}%{" "}
                    {item.estimatedWeeks > 0 ? `· ~${item.estimatedWeeks}w` : "· Ready"}
                  </span>
                </div>
                <div className="relative h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-ocean transition-all duration-300"
                    style={{ width: `${item.currentLevel}%` }}
                  />
                  <div
                    className="absolute inset-y-0 w-0.5 bg-electric"
                    style={{ left: `${item.targetLevel}%` }}
                    title={`Target benchmark: ${item.targetLevel}%`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Predicted Growth Timeline Phases */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="font-display text-sm font-semibold text-ink inline-flex items-center gap-1.5">
            <CalendarClock size={15} className="text-electric-text" />
            Predicted growth milestones
          </h4>
          <button
            type="button"
            onClick={() => onNavigate("Roadmap")}
            className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline cursor-pointer"
          >
            View Roadmap
            <ArrowRight size={13} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {predictedMilestones.map((phase) => (
            <div
              key={phase.window}
              className="rounded-md border border-outline bg-surface-low p-4 space-y-1.5"
            >
              <p className="font-mono text-[11px] font-semibold text-electric-text">
                {phase.window}
              </p>
              <p className="text-xs font-semibold text-ink">{phase.title}</p>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {phase.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
