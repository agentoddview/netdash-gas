const StaffPage: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<StaffTab>("overview");
  const toast = useToast();

  const perms = user?.permissions;
  const isSupervisorPlus =
    perms?.isSupervisor || perms?.isAdmin || (perms?.administration ?? 0) >= 4;

  if (!isSupervisorPlus) {
    return <Navigate to="/" replace />;
  }

  const adminLevel = perms.administration ?? 0;
  const isSeniorSupervisor = adminLevel >= 6;
  const isLeadSupervisor = adminLevel >= 8;
  const discordUserId = user.discord?.id ?? null;
