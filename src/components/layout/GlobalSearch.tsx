"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { globalSearch } from "@/app/staff-actions";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";

type SearchResults = Awaited<ReturnType<typeof globalSearch>>;

export function GlobalSearchDialog() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [isPending, startTransition] = useTransition();

  const runSearch = useCallback((value: string) => {
    startTransition(async () => {
      const data = await globalSearch(value);
      setResults(data);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults(null);
      return;
    }
    const timer = setTimeout(() => {
      if (query.trim().length >= 2) runSearch(query);
      else setResults(null);
    }, 200);
    return () => clearTimeout(timer);
  }, [query, open, runSearch]);

  if (!open) return null;

  return (
    <Dialog title="Search" hideHeader onClose={() => setOpen(false)} className="max-w-xl">
        <div className="flex h-12 items-center gap-2.5 border-b border-border pl-4 pr-2.5">
          <Search aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
          <input
            autoFocus
            aria-label="Search issues, docs, members and the mod log"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search issues, docs, members, mod log…"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-subtle-foreground"
          />
          {isPending && <Spinner className="text-muted-foreground" />}
          <Button type="button" variant="ghost" size="icon-xs" aria-label="Close search" onClick={() => setOpen(false)}>
            <X />
          </Button>
        </div>

        <div className="max-h-[50vh] overflow-y-auto p-2 text-[13px]">
          {!query.trim() && (
            <p className="px-2 py-4 text-muted-foreground">
              Type at least 2 characters to search.
            </p>
          )}

          {results && results.issues.length > 0 && (
            <section className="mb-3">
              <h3 className="px-2 py-1 text-xs text-muted-foreground">
                Issues
              </h3>
              {results.issues.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-2 py-1.5 outline-none hover:bg-foreground/5 focus-visible:bg-foreground/8"
                >
                  <span className="font-mono text-xs text-muted-foreground">
                    {item.ref}
                  </span>{" "}
                  {item.title}
                </Link>
              ))}
            </section>
          )}

          {results && results.notes.length > 0 && (
            <section className="mb-3">
              <h3 className="px-2 py-1 text-xs text-muted-foreground">
                Playbooks
              </h3>
              {results.notes.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-2 py-1.5 outline-none hover:bg-foreground/5 focus-visible:bg-foreground/8"
                >
                  {item.title}
                </Link>
              ))}
            </section>
          )}

          {results && results.members.length > 0 && (
            <section className="mb-3">
              <h3 className="px-2 py-1 text-xs text-muted-foreground">
                Members
              </h3>
              {results.members.map((item: { id: string; discordId: string; role: string; href: string }) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-2 py-1.5 outline-none hover:bg-foreground/5 focus-visible:bg-foreground/8"
                >
                  {item.discordId} · {item.role}
                </Link>
              ))}
            </section>
          )}

          {results && results.reports.length > 0 && (
            <section>
              <h3 className="px-2 py-1 text-xs text-muted-foreground">
                Mod log
              </h3>
              {results.reports.map((item: {
                id: string;
                title: string;
                status: string;
                category: string;
                subject: string | null;
                href: string;
              }) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-2 py-1.5 outline-none hover:bg-foreground/5 focus-visible:bg-foreground/8"
                >
                  {item.title}
                  {item.subject && (
                    <span className="text-xs text-muted-foreground"> · {item.subject}</span>
                  )}
                  <span className="text-xs text-muted-foreground"> · {item.status}</span>
                </Link>
              ))}
            </section>
          )}

          {query.trim().length >= 2 &&
            results &&
            results.issues.length === 0 &&
            results.notes.length === 0 &&
            results.members.length === 0 &&
            results.reports.length === 0 &&
            !isPending && (
              <p className="px-2 py-4 text-muted-foreground">
                Nothing matches &ldquo;{query}&rdquo;. Try an issue key, a Discord ID or fewer words.
              </p>
            )}
        </div>
    </Dialog>
  );
}

export function GlobalSearchTrigger() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return <GlobalSearchDialog />;
}
