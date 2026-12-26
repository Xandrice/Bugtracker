import { AllIssuesHeader } from "@/components/issues/AllIssuesHeader";
import { BacklogView } from "@/components/issues/BacklogView";
import { PageContainer } from "@/components/ui/PageHeader";

export default function BacklogIssuesPage() {
    return (
        <PageContainer maxWidth="100%">
            <AllIssuesHeader view="backlog" />
            <BacklogView />
        </PageContainer>
    );
}
