import { globalStyles } from "./dashboard";
import SettingsOverlay from "./components/settings/SettingsOverlay";

const SettingsPage: React.FC = () => (
  <>
    <style>{globalStyles}</style>
    <SettingsOverlay />
  </>
);

export default SettingsPage;
