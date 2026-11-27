import { formatCompactMoney, formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MonthlyPoint } from "@/lib/data/types";

export function TrendChart({ data, height = 220 }: { data: MonthlyPoint[]; height?: number }) {
  const width = 840;
  const padX = 8;
  const padTop = 16;
  const padBottom = 28;
  const chartHeight = height - padTop - padBottom;
  const max = Math.max(1, ...data.map((d) => d.sales), ...data.map((d) => d.collected));
  const stepX = data.length > 1 ? (width - padX * 2) / (data.length - 1) : 0;
  const x = (index: number) => padX + index * stepX;
  const y = (value: number) => padTop + chartHeight - (value / max) * chartHeight;

  const line = (key: "sales" | "collected") =>
    data.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(point[key]).toFixed(1)}`).join(" ");

  const area = `${line("sales")} L${x(data.length - 1).toFixed(1)},${padTop + chartHeight} L${padX},${padTop + chartHeight} Z`;

  return (
    <div>
      <div className="mb-3 flex items-center gap-4 text-[11px] text-ink-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-brand-600" /> Sales
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" /> Collected
        </span>
        <span className="ml-auto">Peak {formatCompactMoney(max)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Monthly sales trend">
        <defs>
          <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f6a60" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#1f6a60" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <g key={ratio}>
            <line
              x1={padX}
              x2={width - padX}
              y1={padTop + chartHeight * ratio}
              y2={padTop + chartHeight * ratio}
              stroke="#e8ebef"
              strokeDasharray={ratio === 1 ? undefined : "3 5"}
            />
            <text
              x={padX}
              y={padTop + chartHeight * ratio - 4}
              fontSize="9"
              fill="#97a1ae"
            >
              {formatCompactMoney(max * (1 - ratio))}
            </text>
          </g>
        ))}
        <path d={area} fill="url(#salesFill)" />
        <path d={line("sales")} fill="none" stroke="#1f6a60" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        <path
          d={line("collected")}
          fill="none"
          stroke="#34d399"
          strokeWidth="1.8"
          strokeDasharray="5 4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {data.map((point, index) => (
          <g key={point.month}>
            <circle cx={x(index)} cy={y(point.sales)} r="2.6" fill="#fff" stroke="#1f6a60" strokeWidth="1.8">
              <title>{`${point.label}: ${formatMoney(point.sales)} sales · ${formatMoney(point.collected)} collected`}</title>
            </circle>
            {index % 2 === 0 || index === data.length - 1 ? (
              <text x={x(index)} y={height - 8} fontSize="9.5" fill="#677283" textAnchor="middle">
                {point.label}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function BarList({
  items,
  valueFormatter = formatMoney,
  tone = "brand",
  emptyLabel = "No data",
}: {
  items: { label: string; value: number; hint?: string }[];
  valueFormatter?: (value: number) => string;
  tone?: "brand" | "amber" | "rose" | "emerald" | "sky";
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const tones = {
    brand: "bg-brand-500",
    amber: "bg-amber-400",
    rose: "bg-rose-400",
    emerald: "bg-emerald-500",
    sky: "bg-sky-400",
  };
  if (!items.length) return <p className="px-5 py-8 text-center text-xs text-ink-500">{emptyLabel}</p>;
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="truncate text-xs font-medium text-ink-700">{item.label}</span>
            <span className="tabular shrink-0 text-xs font-semibold text-ink-900">{valueFormatter(item.value)}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
            <div className={cn("h-full rounded-full", tones[tone])} style={{ width: `${(item.value / max) * 100}%` }} />
          </div>
          {item.hint ? <p className="mt-1 text-[10px] text-ink-400">{item.hint}</p> : null}
        </li>
      ))}
    </ul>
  );
}

const AGEING_COLORS: Record<string, string> = {
  current: "#34d399",
  "1-30": "#fbbf24",
  "31-60": "#fb923c",
  "61-90": "#f87171",
  "90+": "#be123c",
};

export function AgeingDonut({
  data,
  size = 168,
}: {
  data: { bucket: string; amount: number; invoices: number }[];
  size?: number;
}) {
  const total = data.reduce((sum, item) => sum + item.amount, 0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 168 168" className="h-full w-full -rotate-90">
          <circle cx="84" cy="84" r={radius} fill="none" stroke="#eef0f3" strokeWidth="18" />
          {total > 0 &&
            data.map((item) => {
              const fraction = item.amount / total;
              const dash = fraction * circumference;
              const circle = (
                <circle
                  key={item.bucket}
                  cx="84"
                  cy="84"
                  r={radius}
                  fill="none"
                  stroke={AGEING_COLORS[item.bucket] ?? "#cbd2da"}
                  strokeWidth="18"
                  strokeDasharray={`${Math.max(0, dash - 1.5)} ${circumference - Math.max(0, dash - 1.5)}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                >
                  <title>{`${item.bucket}: ${formatMoney(item.amount)}`}</title>
                </circle>
              );
              offset += dash;
              return circle;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] font-medium uppercase tracking-wide text-ink-400">Receivables</span>
          <span className="tabular mt-0.5 text-lg font-semibold text-ink-900">{formatCompactMoney(total)}</span>
        </div>
      </div>
      <ul className="w-full flex-1 space-y-2">
        {data.map((item) => (
          <li key={item.bucket} className="flex items-center gap-2 text-xs">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: AGEING_COLORS[item.bucket] ?? "#cbd2da" }}
            />
            <span className="w-14 text-ink-600">{item.bucket === "current" ? "Current" : `${item.bucket}d`}</span>
            <span className="tabular ml-auto font-medium text-ink-800">{formatCompactMoney(item.amount)}</span>
            <span className="tabular w-8 text-right text-[10px] text-ink-400">{formatNumber(item.invoices)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sparkline({ values, tone = "#1f6a60" }: { values: number[]; tone?: string }) {
  const width = 120;
  const height = 32;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const points = values
    .map((value, index) => {
      const x = values.length > 1 ? (index / (values.length - 1)) * width : 0;
      const y = height - ((value - min) / (max - min || 1)) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-8 w-28" aria-hidden>
      <polyline points={points} fill="none" stroke={tone} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
