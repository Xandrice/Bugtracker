import { PageContainer } from "@/components/ui/PageHeader";

export default function LoadingPage() {
  return (
    <PageContainer>
      <div role="status" aria-live="polite" className="space-y-5">
        <span className="sr-only">Loading…</span>
        <div className="space-y-2">
          <div className="aui-skeleton h-6 w-48" />
          <div className="aui-skeleton h-4 w-80 max-w-full" />
        </div>
        <div className="aui-card divide-y divide-border">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="flex items-center gap-4 px-4 py-3">
              <div className="aui-skeleton h-4 w-16 shrink-0" />
              <div className="aui-skeleton h-4 w-2/5" />
              <div className="aui-skeleton ml-auto h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
    </PageContainer>
  );
}
