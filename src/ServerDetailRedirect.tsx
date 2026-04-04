import { Navigate, useParams } from "react-router-dom";
import { createDashboardServerState } from "./dashboardNavigation";

const ServerDetailRedirect: React.FC = () => {
  const { serverId } = useParams<{ serverId: string }>();
  return (
    <Navigate
      to="/"
      replace
      state={createDashboardServerState(serverId ?? null)}
    />
  );
};

export default ServerDetailRedirect;
