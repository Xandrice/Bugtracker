import Link from "next/link";
import type { ReactNode } from "react";

/** Underlined tabs whose options are pages, so each view keeps its own URL. */
export function TabLinks({
    label,
    items,
}: {
    label: string;
    items: { href: string; label: ReactNode; icon?: ReactNode; active: boolean }[];
}) {
    return (
        <nav aria-label={label} className="aui-tabs">
            {items.map((item) => (
                <Link
                    key={item.href}
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    className="aui-tabs__tab"
                >
                    {item.icon}
                    {item.label}
                </Link>
            ))}
        </nav>
    );
}
