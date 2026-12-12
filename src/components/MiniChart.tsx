interface BarPoint {
  label: string;
  value: number;
}

interface BarChartProps {
  data: BarPoint[];
  reference?: number | null;
  height?: number;
  accentColor?: string;
  overColor?: string;
}

export function BarChart({
  data,
  reference = null,
  height = 96,
  accentColor = "var(--accent)",
  overColor = "var(--over)",
}: BarChartProps) {
  const maxVal = Math.max(
    1,
    reference ?? 0,
    ...data.map((d) => d.value),
  );
  const w = 320;
  const h = height;
  const padY = 4;
  const usableH = h - padY * 2;
  const count = Math.max(1, data.length);
  const step = w / count;
  const barW = Math.max(1.5, step * 0.68);

  const refY =
    reference !== null && reference > 0
      ? padY + usableH * (1 - reference / maxVal)
      : null;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="w-full block"
      style={{ height }}
    >
      {refY !== null && (
        <line
          x1={0}
          y1={refY}
          x2={w}
          y2={refY}
          stroke="var(--ink-faint)"
          strokeWidth={1}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {data.map((d, i) => {
        const barH = d.value > 0 ? Math.max(2, (d.value / maxVal) * usableH) : 0;
        const x = i * step + (step - barW) / 2;
        const y = padY + usableH - barH;
        const isOver = reference !== null && reference > 0 && d.value > reference;
        return (
          <rect
            key={`${d.label}-${i}`}
            x={x}
            y={y}
            width={barW}
            height={barH}
            fill={isOver ? overColor : accentColor}
            rx={1}
          >
            <title>{`${d.label}: ${d.value}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

interface LinePoint {
  label: string;
  value: number;
}

interface LineChartProps {
  data: LinePoint[];
  height?: number;
  color?: string;
}

export function LineChart({
  data,
  height = 84,
  color = "var(--accent)",
}: LineChartProps) {
  if (data.length === 0) return null;

  const w = 320;
  const h = height;
  const padX = 6;
  const padY = 8;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  const vals = data.map((d) => d.value);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = maxV - minV || 1;

  const pts = data.map((d, i) => {
    const x = data.length === 1 ? w / 2 : padX + (i / (data.length - 1)) * usableW;
    const y = padY + usableH - ((d.value - minV) / span) * usableH;
    return { x, y, ...d };
  });

  const polyline = pts.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="w-full block"
      style={{ height }}
    >
      {pts.length > 1 && (
        <polyline
          fill="none"
          stroke={color}
          strokeWidth={1.75}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          points={polyline}
        />
      )}
      {pts.map((p, i) => (
        <line
          key={`${p.label}-${i}`}
          x1={p.x}
          y1={p.y}
          x2={p.x}
          y2={p.y}
          stroke={color}
          strokeWidth={5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        >
          <title>{`${p.label}: ${p.value}`}</title>
        </line>
      ))}
    </svg>
  );
}
