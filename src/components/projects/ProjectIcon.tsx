import { Bug, Car, Coins, Folder, Globe, Map, Palette, Rocket, Server, Shield, Users, Wrench, type LucideIcon } from "lucide-react";
import type { ProjectIconName } from "@/lib/projects";
import { cn } from "@/components/ui/cn";

export const PROJECT_ICON_COMPONENTS: Record<ProjectIconName, LucideIcon> = {
    folder: Folder, globe: Globe, car: Car, coins: Coins, shield: Shield, map: Map,
    wrench: Wrench, bug: Bug, rocket: Rocket, users: Users, palette: Palette, server: Server,
};

const SIZES = { xs: "h-5 w-5 rounded-[5px] [&_svg]:h-3 [&_svg]:w-3", md: "h-9 w-9 rounded-lg [&_svg]:h-[18px] [&_svg]:w-[18px]" };

/** The project's icon on a tint of its own colour. */
export function ProjectIcon({ project, size = "xs", className }: {
    project: { color: string; icon: string };
    size?: keyof typeof SIZES;
    className?: string;
}) {
    const Icon = PROJECT_ICON_COMPONENTS[project.icon as ProjectIconName] ?? Folder;
    return (
        <span
            aria-hidden="true"
            className={cn("inline-flex shrink-0 items-center justify-center", SIZES[size], className)}
            style={{
                backgroundColor: `color-mix(in oklab, ${project.color} 20%, transparent)`,
                color: `color-mix(in oklab, ${project.color} 80%, var(--foreground))`,
            }}
        >
            <Icon />
        </span>
    );
}

/** Neutral tile for areas that are not a project. */
export function AreaIcon({ icon: Icon }: { icon: LucideIcon }) {
    return (
        <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/14 text-primary-ink">
            <Icon className="h-[18px] w-[18px]" />
        </span>
    );
}

/** Small outlined chip naming the project an issue is in. */
export function ProjectChip({ project, className }: { project: { name: string; color: string }; className?: string }) {
    return (
        <span className={cn("aui-badge aui-badge--xs max-w-40", className)} title={`Project: ${project.name}`}>
            <span className="aui-badge__dot" style={{ background: project.color }} />
            <span className="truncate">{project.name}</span>
        </span>
    );
}

export function projectOptions(projects: { id: string; name: string; color: string; icon: string }[], none = "No project") {
    return [
        { value: "", label: none },
        ...projects.map((project) => ({ value: project.id, label: project.name, icon: <ProjectIcon project={project} className="h-4 w-4 [&_svg]:h-2.5 [&_svg]:w-2.5" /> })),
    ];
}
