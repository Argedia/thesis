import type { HTMLAttributes, ReactNode } from "react";

type StatusTone = "info" | "success" | "error";

interface StatusMessageProps extends HTMLAttributes<HTMLParagraphElement> {
  children: ReactNode;
  tone?: StatusTone;
}

export function StatusMessage({ children, className = "", tone = "info", ...props }: StatusMessageProps) {
  const live = tone === "error" ? "assertive" : "polite";
  return (
    <p className={`ui-status ui-status--${tone} ${className}`.trim()} role={tone === "error" ? "alert" : "status"} aria-live={live} {...props}>
      {children}
    </p>
  );
}
