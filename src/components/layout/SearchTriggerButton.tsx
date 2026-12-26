"use client";

import { Search } from "lucide-react";
import { Kbd } from "@/components/ui/Kbd";

export const openGlobalSearch = () =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));

export function SearchTriggerButton() {
  return (
    <button
      type="button"
      onClick={openGlobalSearch}
      className="aui-field relative hidden h-8 w-60 cursor-pointer items-center pl-8 pr-1.5 text-left text-subtle-foreground lg:flex"
    >
      <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
      <span>Search or jump to…</span>
      <Kbd className="ml-auto">Ctrl K</Kbd>
    </button>
  );
}
