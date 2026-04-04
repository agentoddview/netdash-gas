import React, { useState } from "react";
import { Shield } from "lucide-react";
import { useAuth } from "../../AuthGate";
import type { Player } from "../../dashboard";
import { ModActionModal } from "./ModActionModal";

export type ModActionPlayer = Pick<
  Player,
  "userId" | "username" | "displayName" | "role" | "rank" | "miles" | "cash"
>;

type ModActionButtonProps = {
  player: ModActionPlayer;
  serverId: string;
};

export const ModActionButton: React.FC<ModActionButtonProps> = ({ player, serverId }) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  if (!user?.permissions?.canModerate) return null;

  return (
    <>
      <button
        className="mod-btn"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        title="Moderator tools"
        type="button"
      >
        <Shield size={14} />
      </button>
      {open ? (
        <ModActionModal
          isOpen={open}
          onClose={() => setOpen(false)}
          player={player}
          serverId={serverId}
        />
      ) : null}
    </>
  );
};

export default ModActionButton;
