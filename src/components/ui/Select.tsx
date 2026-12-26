"use client";

import {
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

export type SelectOption = {
    value: string;
    label: ReactNode;
    /**
     * Optional short label shown in the closed trigger (e.g. "P0" for "P0 (Immediate Attention)").
     * Defaults to label.
     */
    short?: ReactNode;
    icon?: ReactNode;
    disabled?: boolean;
};

export interface SelectProps {
    /** Id of the trigger, so a <label htmlFor> can name it. */
    id?: string;
    name?: string;
    value?: string;
    defaultValue?: string;
    options: SelectOption[];
    onChange?: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
    className?: string;
    triggerClassName?: string;
    menuClassName?: string;
    size?: "xs" | "sm" | "md";
    /** Fill the parent's width. Default true. */
    fullWidth?: boolean;
    /** Scroll the menu past roughly this many options. Default 10. */
    maxVisibleItems?: number;
    "aria-label"?: string;
}

const TRIGGER_SIZES = { xs: "aui-select__trigger--xs", sm: "", md: "aui-select__trigger--md" };
const MENU_GAP = 4;
const EDGE = 8;

/**
 * Themed replacement for a native <select>: a button that opens a listbox.
 * Focus moves to the listbox while it is open and returns to the button after.
 * The menu is portaled out of clipped containers, into the enclosing <dialog>
 * when there is one, because everything outside a modal dialog is inert.
 *
 * A hidden <input> carries the value for plain <form action={serverAction}>.
 */
export function Select({
    id,
    name,
    value,
    defaultValue,
    options,
    onChange,
    placeholder = "Select…",
    disabled,
    className,
    triggerClassName,
    menuClassName,
    size = "sm",
    fullWidth = true,
    maxVisibleItems = 10,
    "aria-label": ariaLabel,
}: SelectProps) {
    const [internal, setInternal] = useState(defaultValue ?? "");
    const current = value ?? internal;
    const [host, setHost] = useState<HTMLElement | null>(null);
    const [highlight, setHighlight] = useState(-1);
    const open = host !== null;

    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const glowRef = useRef<HTMLSpanElement>(null);
    const typed = useRef({ text: "", at: 0 });
    const uid = useId();
    const triggerId = id ?? `${uid}-trigger`;
    const valueId = `${uid}-value`;
    const listId = `${uid}-list`;
    const optionId = (index: number) => `${uid}-option-${index}`;

    const activeIndex = options.findIndex((option) => option.value === current);
    const active = options[activeIndex];

    const show = () => {
        setHighlight(activeIndex >= 0 ? activeIndex : options.findIndex((option) => !option.disabled));
        setHost(triggerRef.current?.closest("dialog") ?? document.body);
    };
    const hide = () => {
        setHost(null);
        triggerRef.current?.focus();
    };
    const commit = (index: number) => {
        const option = options[index];
        if (!option || option.disabled) return;
        if (value === undefined) setInternal(option.value);
        hide();
        onChange?.(option.value);
    };

    // Place the menu, then keep it attached while anything behind it moves.
    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const menu = menuRef.current;
            const anchor = triggerRef.current?.getBoundingClientRect();
            if (!menu || !anchor) return;
            const rowHeight = menu.querySelector<HTMLElement>('[role="option"]')?.offsetHeight ?? 32;
            const wanted = Math.min(menu.scrollHeight + 2, maxVisibleItems * rowHeight + 10);
            const below = window.innerHeight - anchor.bottom - MENU_GAP - EDGE;
            const above = anchor.top - MENU_GAP - EDGE;
            const up = below < Math.min(wanted, 180) && above > below;
            const height = Math.min(wanted, Math.max(up ? above : below, rowHeight * 2));
            menu.style.maxHeight = `${height}px`;
            menu.style.minWidth = `${Math.max(140, anchor.width)}px`;
            menu.style.maxWidth = `min(360px, calc(100vw - ${EDGE * 2}px))`;
            menu.style.top = `${up ? anchor.top - MENU_GAP - height : anchor.bottom + MENU_GAP}px`;
            menu.style.left = `${Math.max(EDGE, Math.min(anchor.left, window.innerWidth - menu.offsetWidth - EDGE))}px`;
        };
        const onScroll = (event: Event) => {
            if (event.target !== menuRef.current) place();
        };
        place();
        menuRef.current?.focus({ preventScroll: true });
        window.addEventListener("scroll", onScroll, true);
        window.addEventListener("resize", place);
        return () => {
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", place);
        };
    }, [open, maxVisibleItems]);

    // One highlight glides to the current option instead of each row repainting.
    useLayoutEffect(() => {
        const glow = glowRef.current;
        const row = menuRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[highlight];
        if (!open || !glow) return;
        glow.style.opacity = row ? "1" : "0";
        if (!row) return;
        glow.style.height = `${row.offsetHeight}px`;
        glow.style.transform = `translateY(${row.offsetTop}px)`;
        row.scrollIntoView({ block: "nearest" });
    }, [open, highlight]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setHost(null);
        };
        document.addEventListener("mousedown", onPointerDown);
        return () => document.removeEventListener("mousedown", onPointerDown);
    }, [open]);

    /** The next enabled option from `from` in direction `step`, wrapping around. */
    const move = (from: number, step: 1 | -1) => {
        for (let count = 1; count <= options.length; count++) {
            const index = (from + step * count + options.length * (count + 1)) % options.length;
            if (!options[index].disabled) return setHighlight(index);
        }
    };

    const typeAhead = (key: string, now: number) => {
        const text = (now - typed.current.at < 600 ? typed.current.text : "") + key.toLowerCase();
        typed.current = { text, at: now };
        const labels = Array.from(menuRef.current?.querySelectorAll('[role="option"]') ?? [], (row) =>
            row.textContent?.trim().toLowerCase() ?? ""
        );
        // Repeating one letter steps through its matches; a longer prefix may stay put.
        const start = text.length === 1 ? highlight + 1 : Math.max(0, highlight);
        for (let count = 0; count < labels.length; count++) {
            const index = (start + count) % labels.length;
            if (!options[index].disabled && labels[index].startsWith(text)) return setHighlight(index);
        }
    };

    const onMenuKey = (event: KeyboardEvent) => {
        if (event.key === "Tab") return hide(); // Focus continues from the trigger.
        const typing = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
        const continuing = event.key === " " && event.timeStamp - typed.current.at < 600;
        if (event.key === "ArrowDown") move(highlight, 1);
        else if (event.key === "ArrowUp") move(highlight, -1);
        else if (event.key === "Home") move(-1, 1);
        else if (event.key === "End") move(options.length, -1);
        else if (event.key === "Escape") hide();
        else if (event.key === "Enter" || (event.key === " " && !continuing)) commit(highlight);
        else if (typing) typeAhead(event.key, event.timeStamp);
        else return;
        event.preventDefault();
        event.stopPropagation();
    };

    return (
        <div className={cn("relative", fullWidth && "w-full", className)}>
            {name && <input type="hidden" name={name} value={current} />}
            <button
                ref={triggerRef}
                type="button"
                id={triggerId}
                disabled={disabled}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                aria-label={ariaLabel}
                aria-describedby={ariaLabel || id ? valueId : undefined}
                onClick={() => (open ? hide() : show())}
                onKeyDown={(event) => {
                    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                    event.preventDefault();
                    if (!open) show();
                }}
                className={cn("aui-select__trigger", TRIGGER_SIZES[size], triggerClassName)}
            >
                <span id={valueId} className="aui-select__value">
                    {active?.icon && <span className="flex shrink-0 items-center">{active.icon}</span>}
                    <span className={cn("truncate", !active && "text-subtle-foreground")}>
                        {active ? active.short ?? active.label : placeholder}
                    </span>
                </span>
                <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="aui-select__chevron"
                >
                    <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
                </svg>
            </button>
            {host &&
                createPortal(
                    <div
                        ref={menuRef}
                        id={listId}
                        role="listbox"
                        tabIndex={-1}
                        aria-labelledby={triggerId}
                        aria-activedescendant={highlight >= 0 ? optionId(highlight) : undefined}
                        onKeyDown={onMenuKey}
                        className={cn("aui-popover aui-select__menu", menuClassName)}
                    >
                        <span ref={glowRef} aria-hidden="true" className="aui-select__glow" />
                        {options.map((option, index) => {
                            const selected = option.value === current;
                            return (
                                <div
                                    key={option.value}
                                    id={optionId(index)}
                                    role="option"
                                    aria-selected={selected}
                                    aria-disabled={option.disabled || undefined}
                                    onMouseMove={() => !option.disabled && highlight !== index && setHighlight(index)}
                                    onClick={() => commit(index)}
                                    className={cn("aui-select__option", size === "xs" && "aui-select__option--xs")}
                                >
                                    <span className="flex min-w-0 items-center gap-2">
                                        {option.icon && (
                                            <span className="flex shrink-0 items-center">{option.icon}</span>
                                        )}
                                        <span className="truncate">{option.label}</span>
                                    </span>
                                    {selected && (
                                        <svg
                                            aria-hidden="true"
                                            viewBox="0 0 16 16"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="1.75"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            className="aui-select__check"
                                        >
                                            <path pathLength={1} d="m3.5 8.5 3 3 6-7" />
                                        </svg>
                                    )}
                                </div>
                            );
                        })}
                    </div>,
                    host
                )}
        </div>
    );
}
