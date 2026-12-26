"use client";

import { useState } from "react";
import { updateProjectMemberRole, removeProjectMember } from "@/app/actions";
import { MoreHorizontal, ShieldAlert, User, Trash2 } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/Menu";
import { Spinner } from "@/components/ui/Spinner";

interface ManageMemberActionsProps {
    memberId: string;
    currentRole: string;
}

export function ManageMemberActions({
    memberId,
    currentRole,
}: ManageMemberActionsProps) {
    const [isUpdating, setIsUpdating] = useState(false);

    async function handleRoleChange(newRole: string) {
        setIsUpdating(true);
        try {
            await updateProjectMemberRole(memberId, newRole);
        } finally {
            setIsUpdating(false);
        }
    }

    async function handleRemove() {
        if (!confirm("Are you sure you want to remove this member?")) return;
        setIsUpdating(true);
        try {
            await removeProjectMember(memberId);
        } finally {
            setIsUpdating(false);
        }
    }

    return (
        <Menu
            label="Member actions"
            disabled={isUpdating}
            triggerClassName={buttonClass({ variant: "ghost", size: "icon-xs" })}
            trigger={isUpdating ? <Spinner /> : <MoreHorizontal />}
        >
            {currentRole !== "Admin" && (
                <MenuItem onClick={() => handleRoleChange("Admin")}>
                    <ShieldAlert />
                    Make admin
                </MenuItem>
            )}
            {currentRole !== "Member" && (
                <MenuItem onClick={() => handleRoleChange("Member")}>
                    <User />
                    Make member
                </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem danger onClick={handleRemove}>
                <Trash2 />
                Remove member
            </MenuItem>
        </Menu>
    );
}
