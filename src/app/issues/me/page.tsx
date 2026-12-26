import { IssueListView } from "@/components/issues/IssueListView";
import type { IssueListParams } from "@/lib/issue-list-state";
import { auth } from "@/../auth";
import { Inbox, Plus } from "lucide-react";
import { redirect } from "next/navigation";
import { PageContainer, PageHeader } from "@/components/ui/PageHeader";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { discordSignInUrl } from "@/lib/auth-urls";
import { SegmentedLinks } from "@/components/ui/SegmentedLinks";
import { ButtonLink } from "@/components/ui/Button";


export default async function MyIssuesPage({
    searchParams,
}: {
    searchParams: Promise<IssueListParams>;
}) {
    const session = await auth();
    if (!session?.user?.id) redirect(discordSignInUrl("/issues/me"));

    const params = await searchParams;
    const watchingView = params.view === "watching";

    return (
        <PageContainer>
            <PageHeader icon={<AreaIcon icon={Inbox} />}
                title="My issues"
                description={
                    watchingView
                        ? "Issues you explicitly watch."
                        : "Issues assigned to you."
                }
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
            <SegmentedLinks
                label="My issues view"
                items={[
                    { href: "/issues/me", label: "Assigned", active: !watchingView },
                    { href: "/issues/me?view=watching", label: "Watching", active: watchingView },
                ]}
            />
            <IssueListView params={params} scope={watchingView ? "watching" : "assigned"} />
        </PageContainer>
    );
}
