"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { IssueAssigneeUser } from "@/lib/issue-assignees";
import { Checkbox } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";

const GAP = 4;
const EDGE = 8;

export function AssigneePicker({ users, value, onChange, label = "Assignees", disabled = false, inline = false }: {
  users: IssueAssigneeUser[];
  value: string[];
  onChange: (ids: string[]) => void;
  label?: string;
  disabled?: boolean;
  /** Push the content below down instead of floating over it, e.g. when a submit button follows. */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const floating = open && !inline;

  const options = new Map(users.map(user => [user.id, user]));
  for (const id of value) if (!options.has(id)) options.set(id, { id, name: id });
  const selectedNames = value.map(id => options.get(id)?.name || id).join(", ");

  // The list lives in the browser's top layer, so a table can neither clip it nor grow around it.
  const place = () => {
    const list = listRef.current;
    const anchor = detailsRef.current?.querySelector("summary")?.getBoundingClientRect();
    if (!list || !anchor) return;
    const { offsetWidth: width, offsetHeight: height } = list;
    const below = anchor.bottom + GAP;
    const fits = below + height <= window.innerHeight - EDGE || anchor.top - GAP - height < EDGE;
    list.style.top = `${fits ? below : anchor.top - GAP - height}px`;
    list.style.left = `${Math.max(EDGE, Math.min(anchor.left, window.innerWidth - width - EDGE))}px`;
  };

  // Every render, because each new name can change the trigger's height.
  useLayoutEffect(() => {
    if (!floating) return;
    if (!listRef.current?.matches(":popover-open")) listRef.current?.showPopover();
    place();
  });

  useEffect(() => {
    if (!floating) return;
    const details = detailsRef.current;
    const list = listRef.current;
    const close = () => { if (details) details.open = false; };
    const onPointerDown = (event: PointerEvent) => {
      if (!details?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
      details?.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      if (list?.matches(":popover-open")) list.hidePopover();
    };
  }, [floating]);

  return <details
    ref={detailsRef}
    className={cn("relative min-w-0", inline ? "max-w-xs" : "max-w-44")}
    onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}
    onBlur={event => {
      if (!inline && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}
  >
    <summary
      aria-label={label}
      aria-disabled={disabled}
      onClick={event => { if (disabled) event.preventDefault(); }}
      className={`aui-select__trigger h-auto min-h-7 list-none py-1 [&::-webkit-details-marker]:hidden ${disabled ? "cursor-wait opacity-50" : ""}`}
    >
      <span title={selectedNames || undefined} className={cn("min-w-0 flex-1", inline ? "break-words" : "truncate")}>{selectedNames || "Unassigned"}</span>
      <ChevronDown aria-hidden="true" className="aui-select__chevron" />
    </summary>
    <div
      ref={listRef}
      popover={inline ? undefined : "manual"}
      className={cn("w-60 max-w-[calc(100vw-3rem)] p-1", inline ? "mt-1 aui-card bg-elevated" : "aui-popover fixed inset-auto")}
    >
      <fieldset disabled={disabled} className="max-h-56 overflow-y-auto">
        <legend className="sr-only">{label}</legend>
        {[...options.values()].map(user => <label key={user.id} className="aui-menu__item">
          <Checkbox checked={value.includes(user.id)} onChange={event => onChange(event.target.checked ? [...value, user.id] : value.filter(id => id !== user.id))} />
          <span className="break-words">{user.name || user.id}</span>
        </label>)}
        {options.size === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">No people available.</p>}
      </fieldset>
      <Button type="button" variant="ghost" size="xs" className="mt-1 w-full justify-start" disabled={disabled || value.length === 0} onClick={() => onChange([])}>Clear assignees</Button>
    </div>
  </details>;
}
