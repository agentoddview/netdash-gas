import {
  Routes,
  Route,
  Navigate,
  useLocation,
  type Location,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardPage from "./dashboard";
import SettingsPage from "./SettingsPage";
import ServersPage from "./ServersPage";
import ServerDetailRedirect from "./ServerDetailRedirect";
import AuthGate from "./AuthGate";
import { GameProvider } from "./GameContext";
import { ThemeProvider } from "./ThemeContext";
import AdminUsersPage from "./AdminUsersPage";
import PlayersPage from "./PlayersPage";
import PlayerDetailPage from "./PlayerDetailPage";
import StatisticsPage from "./StatisticsPage";
import StaffPage from "./StaffPage";
import MapOnlyPage from "./MapOnlyPage";
import ModerationPage from "./ModerationPage";
import { DashboardPreferencesProvider } from "./DashboardPreferencesContext";

const queryClient = new QueryClient();

export default function App() {
  const location = useLocation();
  const backgroundLocation = (
    location.state as { backgroundLocation?: Location } | null
  )?.backgroundLocation;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <GameProvider>
          <DashboardPreferencesProvider>
            <AuthGate>
              <Routes location={backgroundLocation ?? location}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/servers" element={<ServersPage />} />
                <Route path="/servers/:serverId" element={<ServerDetailRedirect />} />
                <Route path="/players" element={<PlayersPage />} />
                <Route path="/players/:robloxUserId" element={<PlayerDetailPage />} />
                <Route path="/statistics" element={<StatisticsPage />} />
                <Route path="/staff" element={<StaffPage />} />
                <Route path="/moderation" element={<ModerationPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/admin/users" element={<AdminUsersPage />} />
                <Route path="/map" element={<MapOnlyPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              {backgroundLocation ? (
                <Routes>
                  <Route path="/settings" element={<SettingsPage />} />
                </Routes>
              ) : null}
            </AuthGate>
          </DashboardPreferencesProvider>
        </GameProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
