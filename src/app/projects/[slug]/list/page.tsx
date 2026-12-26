import { IssueListView } from "@/components/issues/IssueListView";
import { ProjectPage } from "@/components/projects/ProjectPage";
import type { IssueListParams } from "@/lib/issue-list-state";

export default async function ProjectListPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<IssueListParams> }) {
    const [{ slug }, listParams] = await Promise.all([params, searchParams]);
    return (
        <ProjectPage slug={slug} view="list">
            {(project) => <IssueListView params={listParams} scope="all" projectId={project.id} />}
        </ProjectPage>
    );
}
