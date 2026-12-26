import type { CSSProperties, ReactNode } from "react";
import { cn } from "./cn";

interface PageHeaderProps {
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    /** Tile beside the title: a project's own icon, or the area's. */
    icon?: ReactNode;
    /** Views of this area (TabLinks), on the header's bottom edge. */
    tabs?: ReactNode;
    className?: string;
}

/** As a direct child of PageContainer it is a full-width band above the page. */
export function PageHeader({ title, description, actions, icon, tabs, className }: PageHeaderProps) {
    return (
        <header className={cn("page-header", className)}>
            <div className={cn("pt-4", tabs ? "space-y-2" : "pb-4")}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                        {icon}
                        <div className="min-w-0">
                            <h1 className="text-[19px] font-semibold leading-7 tracking-[-0.015em] text-foreground">
                                {title}
                            </h1>
                            {description && (
                                <p className="max-w-[72ch] text-[13px] leading-5 text-muted-foreground">{description}</p>
                            )}
                        </div>
                    </div>
                    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
                </div>
                {tabs}
            </div>
        </header>
    );
}

export function PageContainer({
    maxWidth,
    className,
    children,
}: {
    /** Widest the content column may get, e.g. "48rem". Default 1600px. */
    maxWidth?: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <div
            className={cn("page", className)}
            style={maxWidth ? ({ "--page-max": maxWidth } as CSSProperties) : undefined}
        >
            {children}
        </div>
    );
}
