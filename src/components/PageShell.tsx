import React from "react";
import "./PageShell.css";

type PageShellProps = {
  children: React.ReactNode;
  styles?: string;
  className?: string;
};

type PageContainerProps = {
  children: React.ReactNode;
  className?: string;
};

export const PageContainer: React.FC<PageContainerProps> = ({ children, className }) => (
  <div className={className ? `page-shell__container ${className}` : "page-shell__container"}>
    {children}
  </div>
);

const PageShell: React.FC<PageShellProps> = ({ children, styles, className }) => (
  <div className={className ? `page-shell ${className}` : "page-shell"}>
    {styles ? <style>{styles}</style> : null}
    <PageContainer>{children}</PageContainer>
  </div>
);

export default PageShell;
