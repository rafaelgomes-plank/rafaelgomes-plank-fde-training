"use client";

import { cn } from "@/lib/utils";

type Point = { label: string; value: number };

export type ChartProps = {
  title: string | null;
  data: Point[];
  loading?: boolean;
};

// Neighbours differ in lightness, and the order never changes.
const SLICE_COLORS = [5, 2, 1, 4, 3].map((step) => `var(--chart-${step})`);
const TICKS = 4;

// The data can arrive after the chart, or hold numbers written as text.
function toPoints(data: unknown): Point[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((point) => ({
      label: String(point?.label ?? ""),
      value: Number(point?.value ?? NaN),
    }))
    .filter(({ value }) => Number.isFinite(value));
}

function tickStep(span: number, whole: boolean): number {
  const raw = span / TICKS;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = power * ([1, 2, 5].find((n) => n * power >= raw) ?? 10);
  return whole ? Math.max(1, step) : step;
}

// A scale that always includes zero, with round numbers for its ticks.
export function chartScale(values: number[]) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const step = tickStep(high - low || 1, values.every(Number.isInteger));
  const first = Math.floor(low / step);
  const last = Math.max(first + 1, Math.ceil(high / step));
  const ticks = Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
  const min = ticks[0];
  const span = ticks[ticks.length - 1] - min;
  return { ticks, percent: (value: number) => ((value - min) / span) * 100 };
}

function ChartFrame({
  title,
  points,
  loading,
  children,
}: {
  title: string | null;
  points: Point[];
  loading?: boolean;
  children: React.ReactNode;
}) {
  return (
    <figure className="flex min-w-0 flex-col gap-4">
      {title && <figcaption className="font-semibold">{title}</figcaption>}
      {points.length > 0 && children}
      {points.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {loading ? "Preparing chart…" : "No data to show."}
        </p>
      )}
    </figure>
  );
}

// The same numbers for screen readers, which can't read the drawing.
function ChartTable({ points }: { points: Point[] }) {
  return (
    <table className="sr-only">
      <tbody>
        {points.map(({ label, value }, i) => (
          <tr key={i}>
            <th scope="row">{label}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Plot({
  points,
  scale,
  children,
}: {
  points: Point[];
  scale: ReturnType<typeof chartScale>;
  children: React.ReactNode;
}) {
  return (
    <>
      <ChartTable points={points} />
      <div aria-hidden="true" className="overflow-x-auto">
        <div
          className="flex flex-col gap-2 pt-5 text-xs text-muted-foreground"
          style={{ minWidth: `${points.length * 2.5 + 3}rem` }}
        >
          <div className="flex h-40 gap-3">
            <div className="relative w-9 shrink-0 tabular-nums">
              {scale.ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute right-0 translate-y-1/2"
                  style={{ bottom: `${scale.percent(tick)}%` }}
                >
                  {tick}
                </span>
              ))}
            </div>
            <div className="relative min-w-0 flex-1">
              {scale.ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute inset-x-0 h-px bg-border"
                  style={{ bottom: `${scale.percent(tick)}%` }}
                />
              ))}
              {children}
            </div>
          </div>
          <div className="flex pl-12">
            {points.map(({ label }, i) => (
              <span
                key={i}
                title={label}
                className="min-w-0 flex-1 truncate px-0.5 text-center"
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

export function BarChart({ title, data, loading }: ChartProps) {
  const points = toPoints(data);
  const scale = chartScale(points.map(({ value }) => value));

  return (
    <ChartFrame title={title} points={points} loading={loading}>
      <Plot points={points} scale={scale}>
        <div className="absolute inset-0 flex">
          {points.map(({ label, value }, i) => {
            const bottom = scale.percent(Math.min(0, value));
            const top = scale.percent(Math.max(0, value));
            return (
              <div
                key={i}
                data-bar=""
                title={`${label}: ${value}`}
                className="group/bar relative flex-1"
              >
                <div
                  className={cn(
                    "absolute inset-x-[20%] mx-auto max-w-14 bg-chart-3 transition-opacity group-hover/bar:opacity-80",
                    value < 0 ? "rounded-b" : "rounded-t",
                  )}
                  style={{ bottom: `${bottom}%`, height: `${top - bottom}%` }}
                />
                <span
                  className="absolute inset-x-0 text-center font-medium text-foreground tabular-nums"
                  style={{ bottom: `calc(${top}% + 2px)` }}
                >
                  {value}
                </span>
              </div>
            );
          })}
        </div>
      </Plot>
    </ChartFrame>
  );
}

export function LineChart({ title, data, loading }: ChartProps) {
  const points = toPoints(data);
  const scale = chartScale(points.map(({ value }) => value));
  const places = points.map(({ value }, i) => ({
    x: ((i + 0.5) / points.length) * 100,
    y: scale.percent(value),
  }));

  return (
    <ChartFrame title={title} points={points} loading={loading}>
      <Plot points={points} scale={scale}>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          <polyline
            points={places.map(({ x, y }) => `${x},${100 - y}`).join(" ")}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-chart-3"
          />
        </svg>
        <div className="absolute inset-0 flex">
          {points.map(({ label, value }, i) => (
            <div
              key={i}
              title={`${label}: ${value}`}
              className="group/point relative flex-1"
            >
              <span
                className="absolute left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-chart-3 ring-2 ring-card"
                style={{ bottom: `${places[i].y}%` }}
              />
              <span
                className={cn(
                  "absolute inset-x-0 text-center font-medium text-foreground tabular-nums",
                  // The last value always shows, and the others on hover.
                  i < points.length - 1 &&
                    "opacity-0 group-hover/point:opacity-100",
                )}
                style={{ bottom: `calc(${places[i].y}% + 8px)` }}
              >
                {value}
              </span>
            </div>
          ))}
        </div>
      </Plot>
    </ChartFrame>
  );
}

// One color per slice, so the smallest ones share the last color as "Other".
function toSlices(points: Point[]): Point[] {
  const slices = points.filter(({ value }) => value > 0);
  if (slices.length <= SLICE_COLORS.length) return slices;
  const kept = slices
    .toSorted((a, b) => b.value - a.value)
    .slice(0, SLICE_COLORS.length - 1);
  const rest = slices.filter((slice) => !kept.includes(slice));
  return [
    ...slices.filter((slice) => kept.includes(slice)),
    { label: "Other", value: rest.reduce((sum, { value }) => sum + value, 0) },
  ];
}

function onCircle(share: number): string {
  const angle = share * 2 * Math.PI;
  return `${50 + 49 * Math.sin(angle)} ${50 - 49 * Math.cos(angle)}`;
}

function slicePath(start: number, end: number): string {
  const large = end - start > 0.5 ? 1 : 0;
  return `M50 50 L${onCircle(start)} A49 49 0 ${large} 1 ${onCircle(end)} Z`;
}

export function PieChart({ title, data, loading }: ChartProps) {
  const slices = toSlices(toPoints(data));
  const total = slices.reduce((sum, { value }) => sum + value, 0);
  const arcs = slices.map(({ value }, i) => {
    const before = slices.slice(0, i).reduce((sum, s) => sum + s.value, 0);
    return { start: before / total, end: (before + value) / total };
  });

  return (
    <ChartFrame title={title} points={slices} loading={loading}>
      <div className="flex flex-wrap items-center gap-6">
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="size-36 shrink-0 stroke-card"
          strokeWidth={slices.length > 1 ? 1.5 : 0}
        >
          {slices.length === 1 && (
            <circle cx={50} cy={50} r={49} fill={SLICE_COLORS[0]} data-slice="">
              <title>{`${slices[0].label}: ${slices[0].value}`}</title>
            </circle>
          )}
          {slices.length > 1 &&
            slices.map(({ label, value }, i) => (
              <path
                key={i}
                d={slicePath(arcs[i].start, arcs[i].end)}
                fill={SLICE_COLORS[i]}
                data-slice=""
              >
                <title>{`${label}: ${value}`}</title>
              </path>
            ))}
        </svg>
        <ul className="flex min-w-32 flex-1 flex-col gap-2 text-sm">
          {slices.map(({ label, value }, i) => (
            <li key={i} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full"
                style={{ background: SLICE_COLORS[i] }}
              />
              <span className="min-w-0 break-words text-muted-foreground">
                {label}
              </span>
              <span className="font-medium tabular-nums">{value}</span>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}
