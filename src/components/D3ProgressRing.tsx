import React, { useEffect, useRef } from "react";
import * as d3 from "d3";

interface D3ProgressRingProps {
  completed: number;
  total: number;
  size?: number;
  strokeWidth?: number;
}

export function D3ProgressRing({
  completed,
  total,
  size = 56,
  strokeWidth = 5,
}: D3ProgressRingProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const prevAngleRef = useRef<number>(0);

  const ratio = total > 0 ? Math.min(1, Math.max(0, completed / total)) : 0;
  const percentage = Math.round(ratio * 100);
  const targetAngle = ratio * 2 * Math.PI;

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    const center = size / 2;
    const outerRadius = center - 1;
    const innerRadius = Math.max(2, outerRadius - strokeWidth);

    const arcGen = d3
      .arc<{ startAngle: number; endAngle: number }>()
      .innerRadius(innerRadius)
      .outerRadius(outerRadius)
      .cornerRadius(strokeWidth / 2);

    let rootGroup = svg.select<SVGGElement>("g.d3-ring-group");
    if (rootGroup.empty()) {
      rootGroup = svg
        .append("g")
        .attr("class", "d3-ring-group")
        .attr("transform", `translate(${center}, ${center})`);

      rootGroup
        .append("path")
        .attr("class", "d3-ring-track")
        .attr("fill", "var(--border-subtle)")
        .attr("fill-opacity", 0.45);

      rootGroup
        .append("path")
        .attr("class", "d3-ring-fill")
        .attr("fill", "var(--color-accent-text)");
    } else {
      rootGroup.attr("transform", `translate(${center}, ${center})`);
    }

    rootGroup
      .select<SVGPathElement>("path.d3-ring-track")
      .attr("d", arcGen({ startAngle: 0, endAngle: 2 * Math.PI }) || "");

    const fgPath = rootGroup.select<SVGPathElement>("path.d3-ring-fill");
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const startAngle = prevAngleRef.current;
    prevAngleRef.current = targetAngle;

    if (prefersReducedMotion || startAngle === targetAngle) {
      fgPath
        .interrupt()
        .attr("fill-opacity", targetAngle > 0.001 ? 1 : 0)
        .attr(
          "d",
          targetAngle > 0.001
            ? arcGen({ startAngle: 0, endAngle: targetAngle }) || ""
            : ""
        );
      return;
    }

    const interpolateAngle = d3.interpolateNumber(startAngle, targetAngle);
    fgPath
      .interrupt()
      .attr("fill-opacity", 1)
      .transition()
      .duration(380)
      .ease(d3.easeCubicOut)
      .attrTween("d", () => (t: number) => {
        const current = interpolateAngle(t);
        if (current <= 0.001) return "";
        return arcGen({ startAngle: 0, endAngle: current }) || "";
      })
      .on("end", () => {
        if (targetAngle <= 0.001) {
          fgPath.attr("fill-opacity", 0).attr("d", "");
        }
      });
  }, [size, strokeWidth, targetAngle]);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      title={`${completed} of ${total} tasks completed (${percentage}%)`}
    >
      <svg
        ref={svgRef}
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`${completed} of ${total} tasks completed (${percentage}%)`}
        className="block"
      />
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[11px] font-semibold text-ink tabular-nums">
        {percentage}%
      </span>
    </div>
  );
}
