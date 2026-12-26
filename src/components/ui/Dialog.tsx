"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";
import { cn } from "./cn";

/**
 * Modal on the native <dialog>: the browser provides the focus trap, the inert
 * page behind it, Escape and focus return. Render it while it should be open.
 */
export function Dialog({
    title,
    hideHeader,
    onClose,
    className,
    children,
}: {
    title: string;
    /** Keeps the title for assistive tech only. */
    hideHeader?: boolean;
    onClose: () => void;
    className?: string;
    children: ReactNode;
}) {
    const ref = useRef<HTMLDialogElement>(null);

    useLayoutEffect(() => {
        const dialog = ref.current;
        if (dialog && !dialog.open) dialog.showModal();
        return () => dialog?.close();
    }, []);

    return (
        <dialog
            ref={ref}
            aria-label={title}
            className={cn("aui-dialog", className)}
            onCancel={(event) => {
                if (event.target !== event.currentTarget) return;
                event.preventDefault();
                onClose();
            }}
            onMouseDown={(event) => {
                // Only the backdrop itself reports the dialog as its target.
                if (event.target !== event.currentTarget) return;
                const box = event.currentTarget.getBoundingClientRect();
                const inside =
                    event.clientX >= box.left && event.clientX <= box.right &&
                    event.clientY >= box.top && event.clientY <= box.bottom;
                if (!inside) onClose();
            }}
        >
            {!hideHeader && (
                <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-1">
                    <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
                    <Button type="button" variant="ghost" size="icon-xs" onClick={onClose} aria-label="Close">
                        <X />
                    </Button>
                </div>
            )}
            {children}
        </dialog>
    );
}
