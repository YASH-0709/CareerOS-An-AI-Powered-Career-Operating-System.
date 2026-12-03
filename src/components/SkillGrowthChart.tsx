import React, { useMemo } from "react";
import { TrendingUp } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { LearningHistoryPoint } from "../types";

interface SkillGrowthChartProps {
  history: LearningHistoryPoint[];
  currentSkillAvg: number | null;
  learningCount: number;
  onOpenLearning?: () => void;
}

interface GrowthChartPoint {
  dateLabel: string;
  fullDate: string;
  courseTitle: string;
  skillProficiency: number;
  learningProgress: number;
}

interface GrowthTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: GrowthChartPoint;
  }>;
}

function SkillGrowthTooltip({ active, payload }: GrowthTooltipProps) {
  if (!active || !payload?.length || !payload[0]?.payload) {
    return null;
  }

  const point = payload[0].payload;
  return (
    <div
      className="rounded-md border px-3 py-2 text-xs shadow-md max-w-[230px]"
      style={{
        backgroundColor: "var(--chart-tooltip-bg)",
        borderColor: "var(--chart-tooltip-border)",
        color: "var(--chart-tooltip-text)",
      }}
    >
      <p className="font-semibold">{point.fullDate}</p>
      {point.courseTitle && (
        <p className="mt-0.5 opacity-80 truncate">{point.courseTitle}</p>
      )}
      <div className="mt-1.5 space-y-0.5 tabular-nums">
        <p>
          Skill proficiency:{" "}
          <span className="font-semibold">{point.skillProficiency}%</span>
        </p>
        <p className="opacity-85">
          Learning avg:{" "}
          <span className="font-semibold">{point.learningProgress}%</span>
        </p>
      </div>
    </div>
  );
}

function formatAxisDate(raw: string): { short: string; full: string } {
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw.trim())
    ? `${raw.trim().replace(" ", "T")}Z`
    : raw;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) {
    return { short: raw.slice(0, 10), full: raw };
  }
  const now = new Date();
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();

  return {
    short: isToday
      ? "Today"
      : dt.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    full: dt.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
  };
}

export function SkillGrowthChart({
  history,
  currentSkillAvg,
  learningCount,
  onOpenLearning,
}: SkillGrowthChartProps) {
  const chartData = useMemo<GrowthChartPoint[]>(() => {
    const trimmed = history.slice(-14);
    return trimmed.map((row, idx) => {
      const formatted = formatAxisDate(row.recorded_at);
      const isLast = idx === trimmed.length - 1;
      const skillVal =
        isLast && currentSkillAvg !== null
          ? currentSkillAvg
          : row.skill_proficiency;

      return {
        dateLabel: formatted.short,
        fullDate: formatted.full,
        courseTitle: row.course_title,
        skillProficiency: Math.min(100, Math.max(0, Math.round(skillVal))),
        learningProgress: Math.min(100, Math.max(0, Math.round(row.avg_progress))),
      };
    });
  }, [history, currentSkillAvg]);

  const first = chartData[0];
  const latest = chartData[chartData.length - 1];
  const delta = first && latest ? latest.skillProficiency - first.skillProficiency : 0;
  const deltaLabel =
    delta > 0 ? `+${delta}% growth` : delta < 0 ? `${delta}% change` : "Steady";

  return (
    <section
      aria-label="Skill proficiency growth over time"
      className="rounded-lg border border-outline bg-surface p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-ink">
            Skill proficiency growth over time
          </h3>
          <p className="text-xs text-ink-secondary mt-0.5">
            Tracks how your skill readiness evolves alongside your learning progress history.
          </p>
        </div>

        {latest && (
          <div className="font-mono text-xs font-semibold text-electric-text tabular-nums whitespace-nowrap shrink-0">
            {latest.skillProficiency}% current · {deltaLabel}
          </div>
        )}
      </div>

      {chartData.length === 0 ? (
        <div className="h-[220px] flex flex-col items-center justify-center text-center border border-dashed border-outline rounded-md p-6">
          <TrendingUp size={22} className="text-ink-muted mb-2" />
          <p className="text-sm font-medium text-ink">
            No learning progress history yet
          </p>
          <p className="text-xs text-ink-secondary mt-1 mb-3 max-w-sm">
            Add courses and update progress in Learn &amp; Upskill to chart your skill proficiency trend over time.
          </p>
          {onOpenLearning && (
            <button
              type="button"
              onClick={onOpenLearning}
              className="text-xs font-semibold text-electric-text hover:underline cursor-pointer"
            >
              Open Learn &amp; Upskill
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-5 text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block w-4 h-0.5 rounded-full"
                style={{ backgroundColor: "var(--chart-bar-done)" }}
              />
              <span>Skill proficiency</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block w-4 border-t-2 border-dashed"
                style={{ borderColor: "var(--chart-axis)" }}
              />
              <span>Learning progress avg</span>
            </span>
          </div>

          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height={230}>
              <LineChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border-divider)"
                />
                <XAxis
                  dataKey="dateLabel"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                  tickFormatter={(val) => `${val}%`}
                />
                <Tooltip content={<SkillGrowthTooltip />} />
                <Line
                  type="monotone"
                  dataKey="learningProgress"
                  name="Learning avg"
                  stroke="var(--chart-axis)"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={{ r: 4, fill: "var(--chart-axis)" }}
                />
                <Line
                  type="monotone"
                  dataKey="skillProficiency"
                  name="Skill proficiency"
                  stroke="var(--chart-bar-done)"
                  strokeWidth={2.5}
                  dot={{
                    r: 3.5,
                    fill: "var(--chart-bar-done)",
                    stroke: "var(--bg-surface)",
                    strokeWidth: 1.5,
                  }}
                  activeDot={{
                    r: 5,
                    fill: "var(--color-accent)",
                    stroke: "var(--bg-surface)",
                    strokeWidth: 1.5,
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-divider flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted tabular-nums">
            <span>
              {chartData.length}{" "}
              {chartData.length === 1 ? "checkpoint recorded" : "checkpoints recorded"}
            </span>
            <span>
              {learningCount}{" "}
              {learningCount === 1 ? "active course" : "active courses"} ·{" "}
              {latest.learningProgress}% learning avg
            </span>
          </div>
        </>
      )}
    </section>
  );
}
