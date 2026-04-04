import React from "react";
import RouteProgressRing from "./RouteProgressRing";
import type { RouteProgressSnapshot } from "../routeProgress/routeProgress";
import "./CompactProgressRow.css";

type CompactProgressRowProps = {
  avatar?: React.ReactNode;
  primary: string;
  secondary?: React.ReactNode;
  tertiary?: React.ReactNode;
  routeLabel?: string | null;
  contextLabel?: string | null;
  snapshot: RouteProgressSnapshot;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  className?: string;
};

const CompactProgressRow: React.FC<CompactProgressRowProps> = ({
  avatar = null,
  primary,
  secondary = null,
  tertiary = null,
  routeLabel = null,
  contextLabel = null,
  snapshot,
  onClick,
  className,
}) => {
  const classes = [
    "compact-progress-row",
    onClick ? "compact-progress-row--interactive" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      <div className="compact-progress-row__main">
        {avatar ? <div className="compact-progress-row__avatar">{avatar}</div> : null}
        <div className="compact-progress-row__copy">
          <div className="compact-progress-row__title-row">
            <strong className="compact-progress-row__title">{primary}</strong>
            {secondary ? <span className="compact-progress-row__secondary">{secondary}</span> : null}
          </div>
          {tertiary ? <div className="compact-progress-row__tertiary">{tertiary}</div> : null}
          <div className="compact-progress-row__meta">
            <span className="compact-progress-row__chip">
              Route {routeLabel && routeLabel.trim().length > 0 ? routeLabel : "N/A"}
            </span>
            {contextLabel ? (
              <span className="compact-progress-row__context">{contextLabel}</span>
            ) : null}
          </div>
        </div>
      </div>
      <RouteProgressRing
        snapshot={snapshot}
        size={56}
        strokeWidth={7}
        label="Complete"
        className="compact-progress-row__ring"
      />
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className={classes}>{content}</div>;
};

export default CompactProgressRow;
