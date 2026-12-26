import { Archive, KanbanSquare, List, ListTodo } from "lucide-react";
import { auth } from "@/../auth";
import { PageHeader } from "@/components/ui/PageHeader";
import { TabLinks } from "@/components/ui/TabLinks";
import { AreaIcon } from "@/components/projects/ProjectIcon";
import { NewIssueButton } from "./NewIssueButton";

export type IssueViewName = "board" | "list" | "backlog";

export const ISSUE_VIEWS = [
    { id: "board", label: "Board", icon: <KanbanSquare /> },
    { id: "list", label: "List", icon: <List /> },
    { id: "backlog", label: "Backlog", icon: <Archive /> },
] as const;

const HREF: Record<IssueViewName, string> = { board: "/boards/main", list: "/issues", backlog: "/issues/backlog" };

/** Shared by the three views of every issue. The board needs a sign-in, so visitors get two tabs. */
export async function AllIssuesHeader({ view }: { view: IssueViewName }) {
    const signedIn = !!(await auth())?.user?.id;
    return (
        <PageHeader
            icon={<AreaIcon icon={ListTodo} />}
            title="All issues"
            actions={signedIn && <NewIssueButton status={view === "backlog" ? "BACKLOG" : undefined} />}
            tabs={
                <TabLinks
                    label="Issue views"
                    items={ISSUE_VIEWS.filter(({ id }) => signedIn || id !== "board").map(({ id, label, icon }) => ({ href: HREF[id], label, icon, active: id === view }))}
                />
            }
        />
    );
}
