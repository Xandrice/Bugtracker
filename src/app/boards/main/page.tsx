import { AllIssuesHeader } from "@/components/issues/AllIssuesHeader";
import { BoardView } from "@/components/issues/BoardView";
import { PageContainer } from "@/components/ui/PageHeader";

export default async function MainBoardPage({ searchParams }: { searchParams: Promise<{ assignee?: string }> }) {
    const mine = (await searchParams).assignee === "me";
    return (
        <PageContainer maxWidth="100%">
            <AllIssuesHeader view="board" />
            <BoardView basePath="/boards/main" mine={mine} />
        </PageContainer>
    );
}
