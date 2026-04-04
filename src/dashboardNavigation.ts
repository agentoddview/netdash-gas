export type DashboardPanelMode =
  | "servers"
  | "player"
  | "stops"
  | "buses"
  | "route";

export type DashboardSelection =
  | {
      kind: "player";
      userId: number;
      serverId: string | null;
    }
  | {
      kind: "stop";
      stopName: string;
      serverId: string | null;
    };

export type DashboardRouteState = {
  dashboardServerId?: string | null;
  dashboardSelection?: DashboardSelection | null;
  dashboardPanelMode?: DashboardPanelMode;
  dashboardCenterOnPlayer?: boolean;
  dashboardCenterOnStop?: boolean;
};

export const createDashboardServerState = (
  serverId: string | null
): DashboardRouteState => ({
  dashboardServerId: serverId,
  dashboardSelection: null,
  dashboardPanelMode: "servers",
});

export const createDashboardPlayerState = (
  userId: number,
  serverId: string | null,
  options?: {
    panelMode?: DashboardPanelMode;
    centerOnPlayer?: boolean;
  }
): DashboardRouteState => ({
  dashboardServerId: serverId,
  dashboardSelection: {
    kind: "player",
    userId,
    serverId,
  },
  dashboardPanelMode: options?.panelMode ?? "player",
  dashboardCenterOnPlayer: options?.centerOnPlayer ?? false,
});

export const createDashboardStopState = (
  stopName: string,
  serverId: string | null,
  options?: {
    panelMode?: DashboardPanelMode;
    centerOnStop?: boolean;
  }
): DashboardRouteState => ({
  dashboardServerId: serverId,
  dashboardSelection: {
    kind: "stop",
    stopName,
    serverId,
  },
  dashboardPanelMode: options?.panelMode ?? "stops",
  dashboardCenterOnStop: options?.centerOnStop ?? true,
});
