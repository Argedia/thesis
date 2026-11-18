import type { ButtonHTMLAttributes, ReactNode } from "react";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: ReactNode;
  label: string;
}

export function IconButton({ icon, label, className = "", type = "button", ...props }: IconButtonProps) {
  return <button type={type} className={`ui-icon-button ${className}`.trim()} aria-label={label} title={label} {...props}>{icon}</button>;
}
