import { AllIssuesHeader } from "@/components/issues/AllIssuesHeader";
import { IssueListView } from "@/components/issues/IssueListView";
import type { IssueListParams } from "@/lib/issue-list-state";
import { PageContainer } from "@/components/ui/PageHeader";

export default async function AllIssuesPage({ searchParams }: { searchParams: Promise<IssueListParams> }) {
    return (
        <PageContainer maxWidth="100%">
            <AllIssuesHeader view="list" />
            <IssueListView params={await searchParams} scope="all" />
        </PageContainer>
    );
}
