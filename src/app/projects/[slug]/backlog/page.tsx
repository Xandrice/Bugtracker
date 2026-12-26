import { BacklogView } from "@/components/issues/BacklogView";
import { ProjectPage } from "@/components/projects/ProjectPage";

export default async function ProjectBacklogPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    return (
        <ProjectPage slug={slug} view="backlog">
            {(project) => <BacklogView projectId={project.id} />}
        </ProjectPage>
    );
}
