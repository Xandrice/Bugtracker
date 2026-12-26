import { BoardView } from "@/components/issues/BoardView";
import { ProjectPage } from "@/components/projects/ProjectPage";

export default async function ProjectBoardPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ assignee?: string }> }) {
    const [{ slug }, { assignee }] = await Promise.all([params, searchParams]);
    return (
        <ProjectPage slug={slug} view="board">
            {(project) => <BoardView projectId={project.id} basePath={project.path} mine={assignee === "me"} />}
        </ProjectPage>
    );
}
