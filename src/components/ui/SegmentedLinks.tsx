import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "./cn";

/** Segmented control whose options are pages, so each view keeps its own URL. */
export function SegmentedLinks({
    label,
    items,
    className,
}: {
    label: string;
    items: { href: string; label: ReactNode; active: boolean }[];
    className?: string;
}) {
    return (
        <nav aria-label={label} className={cn("aui-segmented", className)}>
            {items.map((item) => (
                <Link
                    key={item.href}
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    className="aui-segmented__opt"
                >
                    {item.label}
                </Link>
            ))}
        </nav>
    );
}
