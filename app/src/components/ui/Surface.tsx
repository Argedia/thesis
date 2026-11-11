import type { HTMLAttributes, ReactNode } from "react";

interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  raised?: boolean;
}

export function Surface({ children, className = "", raised = false, ...props }: SurfaceProps) {
  return <div className={`ui-surface${raised ? " ui-surface--raised" : ""} ${className}`.trim()} {...props}>{children}</div>;
}
