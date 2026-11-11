import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
}

export function Button({ children, className = "", variant = "secondary", size = "md", isLoading = false, type = "button", disabled, ...props }: ButtonProps) {
  return (
    <button type={type} className={`ui-button ui-button--${variant} ui-button--${size} ${className}`.trim()} disabled={disabled || isLoading} {...props}>
      {isLoading ? <span aria-hidden="true">…</span> : null}
      <span>{children}</span>
    </button>
  );
}
