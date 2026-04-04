import React from "react";

export interface PlayerStatsProps {
  miles?: number | null;
  cash?: number | null;
  vehicleId?: string | number | null;
  bus?: string | null;
  speedMph?: number | null;
  routeCode?: string | number | null;
  currentStopCode?: string | null;
  nextStop?: string | null;
  serviceName?: string | null;
  hideCurrentStop?: boolean;
}

const formatNumber = (value: number | null | undefined) => {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  return value;
};

const formatMiles = (value: number | null | undefined) => {
  const n = formatNumber(value);
  if (n === null) return null;
  return n.toFixed(2);
};

const formatCurrency = (value: number | null | undefined) => {
  const n = formatNumber(value);
  if (n === null) return null;
  return n.toLocaleString();
};

export const PlayerStats: React.FC<PlayerStatsProps> = ({
  miles,
  cash,
  vehicleId,
  bus,
  speedMph,
  routeCode,
  currentStopCode,
  nextStop,
  serviceName,
  hideCurrentStop = false,
}) => {
  const stats: { label: string; value: string; title?: string }[] = [];

  if (vehicleId !== null && vehicleId !== undefined && vehicleId !== "") {
    stats.push({ label: "Vehicle", value: String(vehicleId) });
  }
  if (typeof bus === "string" && bus.trim().length > 0) {
    const busValue = bus.trim();
    stats.push({ label: "Bus", value: busValue, title: busValue });
  }

  const speedVal = formatNumber(speedMph);
  stats.push({ label: "Speed", value: speedVal !== null ? `${Math.round(speedVal)} mph` : "N/A" });

  const routeValue =
    routeCode === null || routeCode === undefined || routeCode === "" || routeCode === 0
      ? "N/A"
      : String(routeCode);
  stats.push({ label: "Route", value: routeValue });

  if (!hideCurrentStop) {
    const stopValue =
      typeof currentStopCode === "string" && currentStopCode.trim().length > 0
        ? currentStopCode.trim()
        : "N/A";
    stats.push({ label: "Current Stop", value: stopValue, title: stopValue });
  }

  const nextStopValue =
    typeof nextStop === "string" && nextStop.trim().length > 0
      ? nextStop.trim()
      : "—";
  stats.push({ label: "Next Stop", value: nextStopValue, title: nextStopValue });

  const milesVal = formatMiles(miles);
  stats.push({ label: "Miles", value: milesVal ?? "0" });

  const cashVal = formatCurrency(cash);
  stats.push({ label: "Cash", value: cashVal ?? "0" });

  if (stats.length === 0 && !serviceName) return null;

  return (
    <div style={{ width: "100%", display: "grid", gap: "6px" }}>
      {stats.length > 0 && (
        <div
          className="player-stats-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
            gap: "6px",
          }}
        >
          {stats.map((stat) => (
            <div
              key={`${stat.label}-${stat.value}`}
              className="pill"
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                gap: "2px",
              }}
            >
              <span className="muted small" style={{ textTransform: "uppercase", letterSpacing: "0.02em" }}>
                {stat.label}
              </span>
              <span
                title={stat.title ?? stat.value}
                style={{
                  fontWeight: 600,
                  fontSize: "12px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  width: "100%",
                }}
              >
                {stat.value}
              </span>
            </div>
          ))}
        </div>
      )}
      {serviceName && (
        <div className="muted small" style={{ marginTop: stats.length ? 4 : 0 }}>
          Service: <span style={{ fontWeight: 600 }}>{serviceName}</span>
        </div>
      )}
    </div>
  );
};

export default PlayerStats;
