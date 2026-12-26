import { IssueListView } from "@/components/issues/IssueListView";
import type { IssueListParams } from "@/lib/issue-list-state";
import { ListFilter, Plus, AlertTriangle } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { Card, CardBody } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";

export default async function BugTriagePage({ searchParams }: { searchParams: Promise<IssueListParams> }) {
    const params = await searchParams;

    return (
        <PageContainer>
            <PageHeader icon={<AreaIcon icon={ListFilter} />}
                title="Triage"
                description="Review and categorize newly reported bugs before assignment."
                actions={
                    <ButtonLink
                        href="/issues/new"
                        variant="primary"
                    >
                        <Plus />
                        New issue
                    </ButtonLink>
                }
            />
            <Card className="border-warning/30 bg-warning/8">
                <CardBody className="flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <div>
                        <div className="font-semibold text-foreground">Triage goals</div>
                        <p className="text-muted-foreground">
                            Review new unassigned issues, set their priority and type, then assign an owner.
                        </p>
                    </div>
                </CardBody>
            </Card>
            <IssueListView params={params} scope="triage" />
        </PageContainer>
    );
}
