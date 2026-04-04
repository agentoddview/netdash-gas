import type { RouteProgressSnapshot } from "../routeProgress/routeProgress";

type RouteProgressRingProps = {
  snapshot: RouteProgressSnapshot;
  size?: number;
  strokeWidth?: number;
  className?: string;
  label?: string | null;
};

const GREEN = "#22c55e";
const GRAY = "rgba(148, 163, 184, 0.28)";

const RouteProgressRing: React.FC<RouteProgressRingProps> = ({
  snapshot,
  size = 72,
  strokeWidth = 8,
  className,
  label = null,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const percent = snapshot.percent ?? 0;
  const dashOffset = circumference * (1 - percent);

  return (
    <div
      className={className}
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
    >
      <div
        style={{
          position: "relative",
          width: size,
          height: size,
          display: "grid",
          placeItems: "center",
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`Route completion ${snapshot.percentLabel}`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={GRAY}
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={GREEN}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: "stroke-dashoffset 200ms ease" }}
          />
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            textAlign: "center",
            lineHeight: 1,
          }}
        >
          <span style={{ fontSize: Math.max(12, size * 0.22), fontWeight: 700 }}>
            {snapshot.percentLabel}
          </span>
        </div>
      </div>
      {label ? (
        <span style={{ fontSize: 11, color: "var(--muted)", letterSpacing: "0.06em", textTransform: "uppercase" }}>
          {label}
        </span>
      ) : null}
    </div>
  );
};

export default RouteProgressRing;
