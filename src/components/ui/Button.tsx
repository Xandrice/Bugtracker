import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ComponentProps } from "react";
import { cn } from "./cn";
import { Spinner } from "./Spinner";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger" | "success";
type Size = "xs" | "sm" | "md" | "lg" | "icon" | "icon-xs";

const VARIANTS: Record<Variant, string> = {
    primary: "aui-btn--primary",
    secondary: "aui-btn--secondary",
    outline: "aui-btn--outline",
    ghost: "aui-btn--ghost",
    danger: "aui-btn--danger",
    success: "aui-btn--success",
};

const SIZES: Record<Size, string> = {
    xs: "aui-btn--xs",
    sm: "",
    md: "aui-btn--md",
    lg: "aui-btn--lg",
    icon: "aui-btn--icon",
    "icon-xs": "aui-btn--icon-xs",
};

type ButtonStyle = { variant?: Variant; size?: Size; className?: string };

/** The button look on its own, for the rare element that can be neither Button nor ButtonLink. */
export function buttonClass({ variant = "secondary", size = "sm", className }: ButtonStyle = {}) {
    return cn("aui-btn", VARIANTS[variant], SIZES[size], className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: Variant;
    size?: Size;
    /** Blocks clicks, announces busy and swaps the leading icon for a spinner. */
    loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
    { variant, size, loading, className, children, disabled, ...rest },
    ref
) {
    return (
        <button
            ref={ref}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            className={buttonClass({ variant, size, className })}
            {...rest}
        >
            {loading && <Spinner />}
            {children}
        </button>
    );
});

/** A link that looks like a button. Use it whenever the click navigates. */
export function ButtonLink({
    variant,
    size,
    className,
    ...rest
}: Omit<ComponentProps<typeof Link>, "className"> & ButtonStyle) {
    return <Link className={buttonClass({ variant, size, className })} {...rest} />;
}
