import { cn } from "./cn";

/** Decorative: pair it with text or an aria-busy control. */
export function Spinner({ className }: { className?: string }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className={cn("aui-spinner", className)}>
            <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.75" opacity="0.25" />
            <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
    );
}
