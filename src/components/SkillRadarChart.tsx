import React from "react";
import { Compass } from "lucide-react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

export interface SkillRadarPoint {
  skill: string;
  shortLabel: string;
  proficiency: number;
  levelLabel: string;
  evidenceCount?: number;
}

interface SkillRadarChartProps {
  data: SkillRadarPoint[];
  onFocusSkills?: () => void;
}

interface RadarTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: SkillRadarPoint;
    value?: number;
  }>;
}

function SkillRadarTooltip({ active, payload }: RadarTooltipProps) {
  if (!active || !payload?.length || !payload[0]?.payload) {
    return null;
  }

  const item = payload[0].payload;
  const count = item.evidenceCount || 0;
  return (
    <div
      className="rounded-md border px-3 py-2 text-xs shadow-md"
      style={{
        backgroundColor: "var(--chart-tooltip-bg)",
        borderColor: "var(--chart-tooltip-border)",
        color: "var(--chart-tooltip-text)",
      }}
    >
      <p className="font-semibold">{item.skill}</p>
      <p className="mt-0.5 opacity-90 tabular-nums">
        {item.proficiency}% · {item.levelLabel}
      </p>
      {count > 0 && (
        <p className="mt-0.5 opacity-75 tabular-nums">
          {count} {count === 1 ? "evidence link" : "evidence links"}
        </p>
      )}
    </div>
  );
}

export function getProficiencyTier(value: number): string {
  if (value >= 85) return "Advanced";
  if (value >= 65) return "Proficient";
  if (value >= 40) return "Intermediate";
  return "Foundational";
}

export function SkillRadarChart({ data, onFocusSkills }: SkillRadarChartProps) {
  const avgProficiency = data.length
    ? Math.round(data.reduce((sum, item) => sum + item.proficiency, 0) / data.length)
    : 0;

  const chartData =
    data.length > 8
      ? [...data].sort((a, b) => b.proficiency - a.proficiency).slice(0, 8)
      : data;

  const strongestSkill = data.length
    ? data.reduce((best, curr) => (curr.proficiency > best.proficiency ? curr : best), data[0])
    : null;

  return (
    <section
      aria-label="Skill proficiency radar chart"
      className="rounded-lg border border-outline bg-surface p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold text-ink">
            Skill proficiency radar
          </h3>
          <p className="text-xs text-ink-secondary mt-0.5">
            Self-assessed readiness across your added profile skills.
          </p>
        </div>
        {data.length > 0 && (
          <span className="font-mono text-xs font-semibold text-electric-text tabular-nums whitespace-nowrap shrink-0">
            {data.length} {data.length === 1 ? "skill" : "skills"} · {avgProficiency}% avg
          </span>
        )}
      </div>

      {data.length === 0 ? (
        <div className="h-[240px] flex flex-col items-center justify-center text-center border border-dashed border-outline rounded-md p-6">
          <Compass size={22} className="text-ink-muted mb-2" />
          <p className="text-sm font-medium text-ink">
            No skills added yet
          </p>
          <p className="text-xs text-ink-secondary mt-1 mb-3 max-w-xs">
            Add your technical or domain skills in the profile editor to plot your proficiency radar.
          </p>
          {onFocusSkills && (
            <button
              type="button"
              onClick={onFocusSkills}
              className="text-xs font-semibold text-electric-text hover:underline cursor-pointer"
            >
              Add skills to profile
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height={270}>
              <RadarChart cx="50%" cy="50%" outerRadius="72%" data={chartData}>
                <PolarGrid stroke="var(--border-divider)" />
                <PolarAngleAxis
                  dataKey="shortLabel"
                  tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tickCount={5}
                  tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                  axisLine={false}
                />
                <Tooltip content={<SkillRadarTooltip />} />
                <Radar
                  name="Proficiency"
                  dataKey="proficiency"
                  stroke="var(--chart-bar-done)"
                  strokeWidth={2}
                  fill="var(--chart-bar-done)"
                  fillOpacity={0.22}
                  dot={{
                    r: 3.5,
                    fill: "var(--color-accent)",
                    strokeWidth: 1.5,
                    stroke: "var(--bg-surface)",
                  }}
                  activeDot={{
                    r: 5,
                    fill: "var(--color-accent)",
                    stroke: "var(--bg-surface)",
                    strokeWidth: 1.5,
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-divider flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted tabular-nums">
            {data.length < 3 ? (
              <span>Add at least 3 skills to form a multi-axis polygon.</span>
            ) : strongestSkill ? (
              <span>
                Strongest:{" "}
                <span className="font-semibold text-ink">{strongestSkill.skill}</span>{" "}
                ({strongestSkill.proficiency}%)
              </span>
            ) : null}

            {data.length > 8 && (
              <span>Showing top 8 of {data.length} skills</span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
