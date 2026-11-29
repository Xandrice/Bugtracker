"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { FieldRow, Input } from "@/components/ui/Input";
import { API_SCOPE_GROUP_LABELS, API_SCOPES, API_TOKEN_DEFAULT_DAYS, API_TOKEN_MAX_DAYS, type ApiScopeGroup } from "@/lib/api/scopes";
import { PROJECT_ROLES } from "@/lib/project-roles";
import {
    createApiToken,
    getApiTokenSettings,
    revokeApiToken,
    saveApiTokenRoles,
    type ApiTokenRow,
    type ApiTokenSettings,
} from "./api-token-actions";

const GROUPS = Object.keys(API_SCOPE_GROUP_LABELS) as ApiScopeGroup[];

function formatDate(value: string | null) {
    return value ? new Date(value).toLocaleString() : "Never";
}

function StatusBadge({ token }: { token: ApiTokenRow }) {
    if (token.status === "active") return <Badge tone="success">Active</Badge>;
    if (token.status === "expired") return <Badge tone="warning">Expired</Badge>;
    return <Badge tone="danger">Revoked{token.revokedReason === "MEMBER_REMOVED" ? " (member removed)" : token.revokedReason === "EXPOSED_IN_URL" ? " (sent in a URL)" : ""}</Badge>;
}

function TokenTable({ tokens, showOwner, onRevoke, busyId }: { tokens: ApiTokenRow[]; showOwner?: boolean; onRevoke: (id: string) => void; busyId: string | null }) {
    if (!tokens.length) return <p className="text-xs text-muted-foreground">No tokens yet.</p>;
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
                <thead className="text-muted-foreground">
                    <tr>
                        <th className="py-1.5 pr-3 font-medium">Name</th>
                        {showOwner && <th className="py-1.5 pr-3 font-medium">Member</th>}
                        <th className="py-1.5 pr-3 font-medium">Token</th>
                        <th className="py-1.5 pr-3 font-medium">Scopes</th>
                        <th className="py-1.5 pr-3 font-medium">Expires</th>
                        <th className="py-1.5 pr-3 font-medium">Last used</th>
                        <th className="py-1.5 pr-3 font-medium">Status</th>
                        <th className="py-1.5" />
                    </tr>
                </thead>
                <tbody>
                    {tokens.map((token) => (
                        <tr key={token.id} className="border-t border-border align-top">
                            <td className="py-2 pr-3 font-medium text-foreground">{token.name}</td>
                            {showOwner && <td className="py-2 pr-3">{token.owner?.name || token.owner?.id || "—"}</td>}
                            <td className="py-2 pr-3 font-mono">{token.prefix}…</td>
                            <td className="max-w-[260px] py-2 pr-3 text-muted-foreground">{token.scopes.join(", ")}</td>
                            <td className="whitespace-nowrap py-2 pr-3">{formatDate(token.expiresAt)}</td>
                            <td className="whitespace-nowrap py-2 pr-3">{formatDate(token.lastUsedAt)}</td>
                            <td className="py-2 pr-3"><StatusBadge token={token} /></td>
                            <td className="py-2 text-right">
                                {token.status === "active" && (
                                    <Button type="button" size="xs" variant="danger" disabled={busyId === token.id} onClick={() => onRevoke(token.id)}>
                                        {busyId === token.id ? "Revoking…" : "Revoke"}
                                    </Button>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export function ApiTokensPanel() {
    const [settings, setSettings] = useState<ApiTokenSettings | null>(null);
    const [loadError, setLoadError] = useState("");
    const [name, setName] = useState("");
    const [days, setDays] = useState(String(API_TOKEN_DEFAULT_DAYS));
    const [scopes, setScopes] = useState<Set<string>>(() => new Set(API_SCOPES.filter((scope) => scope.defaultOn).map((scope) => scope.key)));
    const [creating, setCreating] = useState(false);
    const [formError, setFormError] = useState("");
    const [newToken, setNewToken] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [roles, setRoles] = useState<Set<string>>(new Set());
    const [savingRoles, setSavingRoles] = useState(false);
    const [rolesMessage, setRolesMessage] = useState("");

    const load = useCallback(async () => {
        try {
            const next = await getApiTokenSettings();
            setSettings(next);
            setRoles(new Set(next.allowedRoles));
            setLoadError("");
        } catch (error) {
            setLoadError(error instanceof Error ? error.message : "Could not load API tokens.");
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const grouped = useMemo(() => GROUPS.map((group) => ({ group, scopes: API_SCOPES.filter((scope) => scope.group === group) })), []);

    const toggleScope = (key: string) => setScopes((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    });

    const create = async () => {
        setCreating(true);
        setFormError("");
        setNewToken(null);
        try {
            const result = await createApiToken({ name, scopes: [...scopes], expiresInDays: Number(days) });
            if (result.error) setFormError(result.error);
            else if (result.token) {
                setNewToken(result.token);
                setCopied(false);
                setName("");
                await load();
            }
        } catch (error) {
            setFormError(error instanceof Error ? error.message : "Could not create the token.");
        } finally {
            setCreating(false);
        }
    };

    const revoke = async (id: string) => {
        if (!window.confirm("Revoke this token? Anything using it stops working immediately.")) return;
        setBusyId(id);
        try {
            const result = await revokeApiToken(id);
            if (result.error) setLoadError(result.error);
            await load();
        } finally {
            setBusyId(null);
        }
    };

    const copy = async () => {
        if (!newToken) return;
        try {
            await navigator.clipboard.writeText(newToken);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

    const saveRoles = async () => {
        setSavingRoles(true);
        setRolesMessage("");
        try {
            const result = await saveApiTokenRoles([...roles]);
            setRolesMessage(result.error || "Saved.");
            await load();
        } finally {
            setSavingRoles(false);
        }
    };

    if (loadError && !settings) return <Card><CardBody className="text-sm text-danger">{loadError}</CardBody></Card>;
    if (!settings) return <Card><CardBody className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Loading API tokens…</CardBody></Card>;

    return (
        <>
            <Card>
                <CardHeader>
                    <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4" />Personal access tokens</CardTitle>
                        <p className="text-xs text-muted-foreground">
                            A token acts as you through the REST API at <code className="font-mono">/api/v1</code>. It can never do more than your role allows,
                            and scopes limit it further. Send it as <code className="font-mono">Authorization: Bearer &lt;token&gt;</code> over HTTPS; never put it in a URL.
                            API docs: <a className="text-primary underline" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">openapi.json</a>.
                        </p>
                    </div>
                </CardHeader>
                <CardBody className="space-y-4">
                    {loadError && <p role="alert" className="text-xs text-danger">{loadError}</p>}
                    {newToken && (
                        <div role="status" className="space-y-2 rounded-md border border-success/40 bg-success/10 p-3">
                            <p className="text-xs font-medium text-foreground">Copy your new token now. It will not be shown again.</p>
                            <div className="flex flex-wrap items-center gap-2">
                                <code className="break-all rounded bg-elevated px-2 py-1 font-mono text-xs">{newToken}</code>
                                <Button type="button" size="xs" onClick={copy}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy"}</Button>
                                <Button type="button" size="xs" variant="ghost" onClick={() => setNewToken(null)}>Done</Button>
                            </div>
                        </div>
                    )}

                    {settings.canCreate ? (
                        <div className="space-y-4 rounded-md border border-border p-3">
                            <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
                                <FieldRow label="Token name" hint="Shown in change logs as “via API (name)”.">
                                    <Input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="e.g. Bot Office" />
                                </FieldRow>
                                <FieldRow label="Expires in (days)">
                                    <Input type="number" min={1} max={API_TOKEN_MAX_DAYS} value={days} onChange={(event) => setDays(event.target.value)} />
                                </FieldRow>
                            </div>
                            <fieldset className="space-y-3">
                                <legend className="text-xs font-medium text-foreground">Scopes</legend>
                                {grouped.map(({ group, scopes: items }) => (
                                    <div key={group} className="space-y-1.5">
                                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{API_SCOPE_GROUP_LABELS[group]}{group === "admin" || group === "danger" ? " — off unless ticked" : ""}</p>
                                        <div className="grid gap-1.5 sm:grid-cols-2">
                                            {items.map((scope) => (
                                                <label key={scope.key} className="flex gap-2 rounded-md border border-border p-2 text-xs">
                                                    <input type="checkbox" checked={scopes.has(scope.key)} onChange={() => toggleScope(scope.key)} />
                                                    <span><span className="font-medium text-foreground">{scope.label}</span> <code className="font-mono text-[10px] text-muted-foreground">{scope.key}</code><br /><span className="text-muted-foreground">{scope.description}</span></span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </fieldset>
                            {formError && <p role="alert" className="text-xs text-danger">{formError}</p>}
                            <Button type="button" variant="primary" size="md" onClick={create} disabled={creating}>
                                {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                {creating ? "Creating…" : "Create token"}
                            </Button>
                        </div>
                    ) : (
                        <p className="text-xs text-muted-foreground">Your role ({settings.role ?? "none"}) cannot create API tokens. Allowed roles: {settings.allowedRoles.join(", ") || "none"}.</p>
                    )}

                    <div className="space-y-2">
                        <p className="text-xs font-medium text-foreground">Your tokens</p>
                        <TokenTable tokens={settings.mine} onRevoke={revoke} busyId={busyId} />
                    </div>
                </CardBody>
            </Card>

            {settings.isOwner && settings.all && (
                <Card>
                    <CardHeader>
                        <div className="space-y-1">
                            <CardTitle>All tokens</CardTitle>
                            <p className="text-xs text-muted-foreground">Every member&apos;s tokens. Owners can revoke any of them.</p>
                        </div>
                    </CardHeader>
                    <CardBody className="space-y-4">
                        <div className="space-y-2 rounded-md border border-border p-3">
                            <p className="text-xs font-medium text-foreground">Roles allowed to create and use tokens</p>
                            <div className="flex flex-wrap gap-3">
                                {PROJECT_ROLES.map((role) => (
                                    <label key={role} className="flex items-center gap-1.5 text-xs">
                                        <input type="checkbox" checked={roles.has(role)} onChange={() => setRoles((current) => { const next = new Set(current); if (next.has(role)) next.delete(role); else next.add(role); return next; })} />
                                        {role}
                                    </label>
                                ))}
                            </div>
                            <p className="text-[11px] text-muted-foreground">Removing a role stops its members&apos; tokens immediately (they are not revoked, so restoring the role brings them back).</p>
                            <div className="flex items-center gap-2">
                                <Button type="button" size="sm" onClick={saveRoles} disabled={savingRoles}>{savingRoles ? "Saving…" : "Save roles"}</Button>
                                {rolesMessage && <span role="status" className="text-xs text-muted-foreground">{rolesMessage}</span>}
                            </div>
                        </div>
                        <TokenTable tokens={settings.all} showOwner onRevoke={revoke} busyId={busyId} />
                    </CardBody>
                </Card>
            )}
        </>
    );
}
