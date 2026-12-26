import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "./cn";

export type Stat = { label: string; value: ReactNode; note?: ReactNode; href?: string };

/** Related figures on one ruled surface. Give a figure an href and it opens the list behind it. */
export function StatStrip({ items, className }: { items: Stat[]; className?: string }) {
    return (
        <div className={cn("aui-stats", className)}>
            {items.map(({ label, value, note, href }) => {
                const content = (
                    <>
                        <span className="aui-stats__label">{label}</span>
                        <span className="aui-stats__value">{value}</span>
                        {note && <span className="aui-stats__note">{note}</span>}
                    </>
                );
                return href ? (
                    <Link key={label} href={href} className="aui-stats__item">{content}</Link>
                ) : (
                    <div key={label} className="aui-stats__item">{content}</div>
                );
            })}
        </div>
    );
}
