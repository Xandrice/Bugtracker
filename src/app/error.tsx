"use client";

import { Button, ButtonLink } from "@/components/ui/Button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-16">
      <h1 className="text-xl font-semibold tracking-[-0.015em]">We couldn’t load this page</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Try again first. If it keeps happening, send an administrator this page’s address and the time it failed.
      </p>
      <div className="mt-5 flex gap-2">
        <Button variant="primary" onClick={reset}>Try again</Button>
        <ButtonLink href="/" variant="ghost">Go home</ButtonLink>
      </div>
    </div>
  );
}
