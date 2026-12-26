"use client";

import Link from "next/link";
import {
    useEffect,
    useId,
    useRef,
    useState,
    type ButtonHTMLAttributes,
    type ComponentProps,
    type KeyboardEvent,
    type ReactNode,
} from "react";
import { cn } from "./cn";

/**
 * Dropdown menu in the browser's top layer (popover API), so a scrolling or
 * clipped parent can never cut it off. Escape and outside clicks are native.
 */
export function Menu({
    label,
    trigger,
    triggerClassName,
    className,
    disabled,
    children,
}: {
    label: string;
    trigger: ReactNode;
    triggerClassName?: string;
    className?: string;
    disabled?: boolean;
    children: ReactNode;
}) {
    const id = useId();
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const close = () => menuRef.current?.hidePopover();
        window.addEventListener("resize", close);
        window.addEventListener("scroll", close, true);
        return () => {
            window.removeEventListener("resize", close);
            window.removeEventListener("scroll", close, true);
        };
    }, [open]);

    const items = () =>
        Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);

    const place = () => {
        const menu = menuRef.current;
        const anchor = triggerRef.current?.getBoundingClientRect();
        if (!menu || !anchor) return;
        const { offsetWidth: width, offsetHeight: height } = menu;
        const below = anchor.bottom + 4;
        const fitsBelow = below + height <= window.innerHeight - 8;
        menu.style.top = `${fitsBelow ? below : Math.max(8, anchor.top - 4 - height)}px`;
        menu.style.left = `${Math.min(Math.max(8, anchor.right - width), window.innerWidth - width - 8)}px`;
    };

    const onKeyDown = (event: KeyboardEvent) => {
        const all = items();
        const index = all.indexOf(document.activeElement as HTMLElement);
        const next =
            event.key === "ArrowDown" ? (index + 1) % all.length
            : event.key === "ArrowUp" ? (index - 1 + all.length) % all.length
            : event.key === "Home" ? 0
            : event.key === "End" ? all.length - 1
            : -1;
        if (next >= 0) {
            event.preventDefault();
            all[next]?.focus();
        } else if (event.key === "Tab") {
            menuRef.current?.hidePopover();
        }
    };

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                popoverTarget={id}
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                disabled={disabled}
                className={triggerClassName}
            >
                {trigger}
            </button>
            <div
                ref={menuRef}
                id={id}
                popover="auto"
                role="menu"
                aria-label={label}
                onKeyDown={onKeyDown}
                onClick={(event) => {
                    if ((event.target as HTMLElement).closest('[role="menuitem"]')) menuRef.current?.hidePopover();
                }}
                onToggle={(event) => {
                    const isOpen = event.newState === "open";
                    setOpen(isOpen);
                    if (!isOpen) return;
                    place();
                    items()[0]?.focus();
                }}
                className={cn("aui-popover aui-menu fixed inset-auto", className)}
            >
                {children}
            </div>
        </>
    );
}

export function MenuItem({
    danger,
    className,
    ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
    return (
        <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={cn("aui-menu__item", danger && "aui-menu__item--danger", className)}
            {...rest}
        />
    );
}

export function MenuLink({
    danger,
    className,
    ...rest
}: ComponentProps<typeof Link> & { danger?: boolean }) {
    return (
        <Link
            role="menuitem"
            tabIndex={-1}
            className={cn("aui-menu__item", danger && "aui-menu__item--danger", className)}
            {...rest}
        />
    );
}

export const MenuLabel = ({ children }: { children: ReactNode }) => (
    <div className="aui-menu__label truncate">{children}</div>
);

export const MenuSeparator = () => <div role="separator" className="aui-menu__sep" />;
