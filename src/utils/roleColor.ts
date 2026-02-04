export type RoleColorInput = {
  team?: string | null;
  teamColor?: string | null;
};

const TEAM_COLOR_PALETTE: Record<string, string> = {
  "Bus Operator": "#f0b232",
  Choosing: "#6b8bff",
  Civilian: "#7dd3fc",
  Passenger: "#9cfab6",
  "Transit Police": "#4ad295",
};

const TRANSIT_POLICE_COLOR = "#00A8FF";
const CHOOSING_COLOR = "#A0A0A0";
const DEFAULT_ROLE_COLOR = "#6a6adf";

export const getRoleColor = ({ team, teamColor }: RoleColorInput) => {
  if (team === "Transit Police") return TRANSIT_POLICE_COLOR;
  if (team === "Choosing") return CHOOSING_COLOR;
  if (teamColor) return teamColor;
  if (team && TEAM_COLOR_PALETTE[team]) return TEAM_COLOR_PALETTE[team];
  return DEFAULT_ROLE_COLOR;
};
