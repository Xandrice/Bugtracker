import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type BadgeTone =
    | "neutral"
    | "primary"
    | "success"
    | "warning"
    | "danger"
    | "info"
    | "purple";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
    tone?: BadgeTone;
    size?: "xs" | "sm";
}

/** Tone classes; combine with `aui-badge` (or use Badge). */
export const BADGE_TONES: Record<BadgeTone, string> = {
    neutral: "",
    primary: "aui-badge--primary",
    success: "aui-badge--success",
    warning: "aui-badge--warning",
    danger: "aui-badge--danger",
    info: "aui-badge--info",
    purple: "aui-badge--purple",
};

export function Badge({ tone = "neutral", size = "sm", className, ...rest }: BadgeProps) {
    return (
        <span
            className={cn("aui-badge", BADGE_TONES[tone], size === "xs" && "aui-badge--xs", className)}
            {...rest}
        />
    );
}
