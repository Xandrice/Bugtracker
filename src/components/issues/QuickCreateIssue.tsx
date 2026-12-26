"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
    type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";

import { createIssue } from "@/app/actions";
import { IssueActionForm, IssueFieldError, useIssueFormState } from "@/components/issues/IssueActionForm";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FieldRow, Input, Textarea } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import { PRIORITY_OPTIONS, STATUS_META, TYPE_OPTIONS, type IssueStatus } from "@/lib/issue-tokens";
import type { ProjectSummary } from "@/lib/projects";
import { projectOptions } from "@/components/projects/ProjectIcon";

type QuickCreateContextValue = {
    /** Opens the form, creating in `status` when given (default Open). */
    open: (status?: IssueStatus) => void;
    close: () => void;
    enabled: boolean;
};

const QuickCreateContext = createContext<QuickCreateContextValue | null>(null);

export function useQuickCreate() {
    return useContext(QuickCreateContext);
}

function SubmitButton() {
    const { pending } = useIssueFormState();
    return (
        <Button type="submit" variant="primary" size="sm" loading={pending}>
            <Plus />
            {pending ? "Creating…" : "Create"}
        </Button>
    );
}

function QuickCreateDialog({ status, projects, initialProjectId, onClose }: {
    status?: IssueStatus;
    projects: ProjectSummary[];
    initialProjectId: string;
    onClose: () => void;
}) {
    const titleRef = useRef<HTMLInputElement>(null);
    const [type, setType] = useState("TASK");
    const [priority, setPriority] = useState("MEDIUM");
    const [projectId, setProjectId] = useState(initialProjectId);
    const project = projects.find((item) => item.id === projectId);

    useEffect(() => {
        titleRef.current?.focus();
    }, []);

    return (
        <Dialog title={status ? `New issue in ${STATUS_META[status].label}` : "New issue"} onClose={onClose}>
                <IssueActionForm action={createIssue} className="space-y-4 p-4">
                    <input type="hidden" name="severity" value="MINOR" />
                    {status && <input type="hidden" name="status" value={status} />}

                    <FieldRow label="Title" htmlFor="quick-title">
                        <Input
                            ref={titleRef}
                            id="quick-title"
                            name="title"
                            placeholder="What needs to be done?"
                            required
                        />
                    <IssueFieldError field="title" />
          </FieldRow>

                    {projects.length > 0 && (
                        <FieldRow label="Project" htmlFor="quick-project">
                            <Select id="quick-project" name="projectId" value={projectId} onChange={setProjectId} options={projectOptions(projects)} />
                            <IssueFieldError field="projectId" />
                        </FieldRow>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                        <FieldRow label="Type" htmlFor="quick-type">
                            <Select
                                id="quick-type"
                                name="type"
                                value={type}
                                onChange={setType}
                                options={TYPE_OPTIONS}
                                size="sm"
                            />
                        <IssueFieldError field="type" />
          </FieldRow>
                        <FieldRow label="Priority" htmlFor="quick-priority">
                            <Select
                                id="quick-priority"
                                name="priority"
                                value={priority}
                                onChange={setPriority}
                                options={PRIORITY_OPTIONS}
                                size="sm"
                            />
                        <IssueFieldError field="priority" />
          </FieldRow>
                    </div>

                    <FieldRow label="Description (optional)" htmlFor="quick-description">
                        <Textarea
                            id="quick-description"
                            name="description"
                            rows={2}
                            placeholder="Steps, links or context"
                        />
                    <IssueFieldError field="description" />
          </FieldRow>

                    <div className="flex items-center justify-between gap-3 pt-1">
                        <Link
                            href={`/issues/new?type=BUG${status === "BACKLOG" ? "&status=BACKLOG" : ""}${project ? `&project=${project.slug}` : ""}`}
                            onClick={onClose}
                            className="text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-ring"
                        >
                            Open the full form
                        </Link>
                        <div className="flex items-center gap-2">
                            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                                Cancel
                            </Button>
                            <SubmitButton />
                        </div>
                    </div>
                </IssueActionForm>
        </Dialog>
    );
}

export function QuickCreateProvider({
    children,
    enabled = true,
    projects,
}: {
    children: ReactNode;
    enabled?: boolean;
    projects: ProjectSummary[];
}) {
    const pathname = usePathname();
    // Remembers where it was opened, so creating an issue (which navigates to it) also closes the form.
    const [request, setRequest] = useState<{ status?: IssueStatus; pathname: string } | null>(null);
    const open = useCallback((status?: IssueStatus) => {
        if (enabled) setRequest({ status, pathname });
    }, [enabled, pathname]);
    const close = useCallback(() => setRequest(null), []);
    const isOpen = request?.pathname === pathname;
    const currentProject = projects.find((project) => pathname.startsWith(`/projects/${project.slug}/`) || pathname === `/projects/${project.slug}`);

    return (
        <QuickCreateContext.Provider value={{ open, close, enabled }}>
            {children}
            {enabled && isOpen && <QuickCreateDialog status={request.status} projects={projects} initialProjectId={currentProject?.id ?? ""} onClose={close} />}
        </QuickCreateContext.Provider>
    );
}

export function QuickCreateTrigger({
    className,
    children,
    fallbackHref = "/issues/new",
    status,
}: {
    className?: string;
    /** Column the new issue starts in. */
    status?: IssueStatus;
    children?: ReactNode;
    fallbackHref?: string;
}) {
    const ctx = useQuickCreate();
    const content = children ?? (
        <>
            <Plus className="h-3.5 w-3.5" />
            New issue
        </>
    );

    if (!ctx?.enabled) {
        return (
            <Link href={fallbackHref} className={className}>
                {content}
            </Link>
        );
    }

    return (
        <button type="button" onClick={() => ctx.open(status)} className={cn(className)}>
            {content}
        </button>
    );
}
