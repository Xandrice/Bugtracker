"use client";

import { Plus } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import type { IssueStatus } from "@/lib/issue-tokens";
import { QuickCreateTrigger } from "./QuickCreateIssue";

export function NewIssueButton({ status }: { status?: IssueStatus }) {
    return (
        <QuickCreateTrigger status={status} className={buttonClass({ variant: "primary" })}>
            <Plus />
            New issue
        </QuickCreateTrigger>
    );
}
