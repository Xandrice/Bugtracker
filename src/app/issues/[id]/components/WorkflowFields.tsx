"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Label } from "@/components/ui/Input";
import { saveIssueWorkflow } from "@/app/actions";
import type { ProjectSummary } from "@/lib/projects";
import { projectOptions } from "@/components/projects/ProjectIcon";
import {
    PRIORITY_OPTIONS,
    SEVERITY_OPTIONS,
    STATUS_OPTIONS,
    TYPE_OPTIONS,
    type IssuePriority,
    type IssueSeverity,
    type IssueStatus,
    type IssueType,
} from "@/lib/issue-tokens";

export function WorkflowFields({
    issueId,
    defaultType,
    defaultPriority,
    defaultSeverity,
    defaultStatus,
    defaultProjectId,
    projects,
}: {
    issueId: string;
    defaultType: IssueType;
    defaultPriority: IssuePriority;
    defaultSeverity: IssueSeverity;
    defaultStatus: IssueStatus;
    defaultProjectId: string | null;
    /** Active projects, plus the current one if it is archived. */
    projects: ProjectSummary[];
}) {
    const [projectId, setProjectId] = useState(defaultProjectId ?? "");
    const [type, setType] = useState<string>(defaultType);
    const [priority, setPriority] = useState<string>(defaultPriority);
    const [severity, setSeverity] = useState<string>(defaultSeverity);
    const [status, setStatus] = useState<string>(defaultStatus);
    const [submitting, setSubmitting] = useState(false);

    return (
        <form
            action={async (formData) => {
                setSubmitting(true);
                try {
                    await saveIssueWorkflow(formData);
                } finally {
                    setSubmitting(false);
                }
            }}
            className="space-y-3"
        >
            <input type="hidden" name="issueId" value={issueId} />
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="priority" value={priority} />
            <input type="hidden" name="severity" value={severity} />
            <input type="hidden" name="status" value={status} />
            {projects.length > 0 && (
                <div className="space-y-1">
                    <Label htmlFor="workflow-project">Project</Label>
                    <Select id="workflow-project" name="projectId" value={projectId} onChange={setProjectId} options={projectOptions(projects)} size="xs" />
                </div>
            )}

            <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                    <Label htmlFor="workflow-type">Type</Label>
                    <Select id="workflow-type" value={type} onChange={setType} options={TYPE_OPTIONS} size="xs" />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="workflow-priority">Priority</Label>
                    <Select
                        id="workflow-priority"
                        value={priority}
                        onChange={setPriority}
                        options={PRIORITY_OPTIONS}
                        size="xs"
                    />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="workflow-severity">Severity</Label>
                    <Select
                        id="workflow-severity"
                        value={severity}
                        onChange={setSeverity}
                        options={SEVERITY_OPTIONS}
                        size="xs"
                    />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="workflow-status">Status</Label>
                    <Select
                        id="workflow-status"
                        value={status}
                        onChange={setStatus}
                        options={STATUS_OPTIONS}
                        size="xs"
                    />
                </div>
            </div>

            <Button type="submit" variant="primary" size="xs" loading={submitting}>
                Save
            </Button>
        </form>
    );
}
