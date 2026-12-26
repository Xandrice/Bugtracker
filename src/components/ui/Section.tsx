import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Collapsible-style section used in detail sidebars. Uses native <details>
 * so it works without JS.
 */
export function Section({
    title,
    children,
    defaultOpen = true,
    action,
    className,
}: {
    title: ReactNode;
    children: ReactNode;
    defaultOpen?: boolean;
    action?: ReactNode;
    className?: string;
}) {
    return (
        <details open={defaultOpen} className={cn("group aui-card", className)}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-[13px] font-semibold text-foreground focus-ring [&::-webkit-details-marker]:hidden">
                <span>{title}</span>
                {action ? (
                    <span onClick={(e) => e.preventDefault()} className="ml-auto">
                        {action}
                    </span>
                ) : (
                    <svg
                        aria-hidden="true"
                        className="h-3 w-3 text-subtle-foreground transition-transform group-open:rotate-180"
                        viewBox="0 0 12 12"
                        fill="none"
                    >
                        <path
                            d="M3 4.5L6 7.5L9 4.5"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                )}
            </summary>
            <div className="px-3 pb-3">{children}</div>
        </details>
    );
}

export const Meta = ({
    label,
    children,
    className,
}: {
    label: ReactNode;
    children: ReactNode;
    className?: string;
}) => (
    <div className={cn("flex flex-col gap-1", className)}>
        <span className="text-xs text-muted-foreground">{label}</span>
        <div className="text-[13px] text-foreground">{children}</div>
    </div>
);

export const Divider = ({ className }: { className?: string }) => (
    <div className={cn("h-px w-full bg-border", className)} />
);

export const EmptyState = ({
    icon,
    title,
    description,
    action,
    className,
}: {
    icon?: ReactNode;
    title: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    className?: string;
}) => (
    <div className={cn("aui-empty", className)}>
        {icon && <div className="aui-empty__icon">{icon}</div>}
        <div className="aui-empty__title">{title}</div>
        {description && <p className="aui-empty__desc">{description}</p>}
        {action && <div className="pt-3">{action}</div>}
    </div>
);
