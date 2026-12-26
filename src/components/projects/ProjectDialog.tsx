"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Check } from "lucide-react";
import { saveProject, setProjectArchived } from "@/app/projects/actions";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FieldRow, Input, Textarea } from "@/components/ui/Input";
import { cn } from "@/components/ui/cn";
import { PROJECT_COLORS, PROJECT_ICONS, type ProjectSummary } from "@/lib/projects";
import { PROJECT_ICON_COMPONENTS } from "./ProjectIcon";

type EditableProject = ProjectSummary & { description: string | null; archived: boolean };

export function ProjectDialog({ project, onClose }: { project?: EditableProject; onClose: () => void }) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [error, setError] = useState("");
    const [color, setColor] = useState<string>(project?.color ?? PROJECT_COLORS[0].value);
    const [icon, setIcon] = useState<string>(project?.icon ?? PROJECT_ICONS[0]);

    const run = (action: () => Promise<{ error?: string; slug?: string }>) => {
        setError("");
        startTransition(async () => {
            try {
                const result = await action();
                if (result.error) return setError(result.error);
                onClose();
                if (!project && result.slug) router.push(`/projects/${result.slug}`);
                else router.refresh();
            } catch {
                setError("Could not save this project. Your entries are still here; try again.");
            }
        });
    };

    return (
        <Dialog title={project ? "Edit project" : "New project"} onClose={onClose}>
            <form
                className="space-y-4 p-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    run(() => saveProject(form));
                }}
            >
                {project && <input type="hidden" name="id" value={project.id} />}
                <FieldRow label="Name" htmlFor="project-name">
                    <Input id="project-name" name="name" required maxLength={60} defaultValue={project?.name} placeholder="e.g. Economy rework" autoFocus />
                </FieldRow>
                <FieldRow label="Description (optional)" htmlFor="project-description">
                    <Textarea id="project-description" name="description" rows={2} maxLength={500} defaultValue={project?.description ?? ""} placeholder="What does this project cover?" />
                </FieldRow>

                <fieldset>
                    <legend className="aui-label mb-2">Color</legend>
                    <div className="flex flex-wrap gap-2">
                        {PROJECT_COLORS.map((option) => (
                            <label key={option.value} title={option.label} className="relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-md has-checked:ring-2 has-checked:ring-foreground has-checked:ring-offset-2 has-checked:ring-offset-elevated has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-ring" style={{ backgroundColor: option.value }}>
                                <input type="radio" name="color" value={option.value} aria-label={option.label} checked={color === option.value} onChange={() => setColor(option.value)} className="absolute inset-0 cursor-pointer opacity-0" />
                                {color === option.value && <Check aria-hidden="true" className="h-3.5 w-3.5 text-black" />}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <fieldset>
                    <legend className="aui-label mb-2">Icon</legend>
                    <div className="flex flex-wrap gap-1.5">
                        {PROJECT_ICONS.map((name) => {
                            const Icon = PROJECT_ICON_COMPONENTS[name];
                            return (
                                <label key={name} className={cn("relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring", icon === name && "border-primary bg-primary/14 text-foreground")}>
                                    <input type="radio" name="icon" value={name} aria-label={name[0].toUpperCase() + name.slice(1)} checked={icon === name} onChange={() => setIcon(name)} className="absolute inset-0 cursor-pointer opacity-0" />
                                    <Icon aria-hidden="true" className="h-4 w-4" />
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                {error && <p role="alert" className="text-xs text-danger-ink">{error}</p>}

                <div className="flex items-center justify-between gap-2 pt-1">
                    {project ? (
                        <Button type="button" variant="ghost" disabled={pending} title={project.archived ? undefined : "Hides the project. Its issues are kept."} onClick={() => run(() => setProjectArchived(project.id, !project.archived))}>
                            {project.archived ? <ArchiveRestore /> : <Archive />}
                            {project.archived ? "Restore" : "Archive"}
                        </Button>
                    ) : <span />}
                    <div className="flex gap-2">
                        <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>Cancel</Button>
                        <Button type="submit" variant="primary" loading={pending}>{project ? "Save changes" : "Create project"}</Button>
                    </div>
                </div>
            </form>
        </Dialog>
    );
}

export function ProjectDialogButton({ project, className, label, children }: {
    project?: EditableProject;
    className?: string;
    /** Accessible name when the button shows only an icon. */
    label?: string;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" className={className} aria-label={label} title={label} onClick={() => setOpen(true)}>
                {children}
            </button>
            {open && <ProjectDialog project={project} onClose={() => setOpen(false)} />}
        </>
    );
}
