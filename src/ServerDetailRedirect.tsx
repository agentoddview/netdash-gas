import { Navigate, useParams } from "react-router-dom";

const ServerDetailRedirect: React.FC = () => {
  const { serverId } = useParams<{ serverId: string }>();
  const target = serverId ? `/?server=${encodeURIComponent(serverId)}` : "/";
  return <Navigate to={target} replace />;
};

export default ServerDetailRedirect;
