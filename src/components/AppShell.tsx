import React from "react";
import AppHeader, { type AppHeaderProps } from "./AppHeader";
import PageShell from "./PageShell";

type AppShellProps = {
  headerProps: AppHeaderProps;
  children: React.ReactNode;
  styles?: string;
};

export const AppShell: React.FC<AppShellProps> = ({ headerProps, children, styles }) => {
  return (
    <PageShell styles={styles}>
      <AppHeader {...headerProps} />
      <main className="app-main">{children}</main>
    </PageShell>
  );
};

export default AppShell;
