import { Prisma, PrismaClient } from '@prisma/client'
import { getApiContext } from './api/context'

// Change-log tables that record "via API (token name)" when written during an API request.
const VIA_MODELS = new Set(['IssueActivity', 'StaffAuditEvent'])

function withVia(data: unknown, via: string) {
    if (Array.isArray(data)) return data.map(row => ({ via, ...row }))
    if (data && typeof data === 'object') return { via, ...(data as Record<string, unknown>) }
    return data
}

function idOf(where: unknown): string | undefined {
    const id = where && typeof where === 'object' ? (where as { id?: unknown }).id : undefined
    return typeof id === 'string' ? id : undefined
}

// The union of every model's argument types is not useful here; these hooks only
// touch `data` and `where`, so they use one loose shape for all models.
type QueryHook = {
    model: string
    args: { data?: unknown; where?: Record<string, unknown> } & Record<string, unknown>
    query: (args: unknown) => Promise<unknown>
}

async function onCreate(params: unknown) {
    const { model, args, query } = params as QueryHook
    const ctx = getApiContext()
    if (!ctx) return query(args)
    const result = await query(VIA_MODELS.has(model) ? { ...args, data: withVia(args.data, ctx.via) } : args)
    const id = (result as { id?: unknown } | null)?.id
    if (typeof id === 'string') ctx.created.push({ model, id })
    return result
}

async function onCreateMany(params: unknown) {
    const { model, args, query } = params as QueryHook
    const ctx = getApiContext()
    return query(ctx && VIA_MODELS.has(model) ? { ...args, data: withVia(args.data, ctx.via) } : args)
}

async function onUpdate(params: unknown, many: boolean) {
    const { model, args, query } = params as QueryHook
    const ctx = getApiContext()
    const guard = ctx?.expectedVersion
    if (!ctx || !guard || guard.used || guard.model !== model || idOf(args.where) !== guard.id) return query(args)
    guard.used = true
    const guarded = { ...args, where: { ...args.where, version: guard.version } }
    if (many) {
        const result = await query(guarded)
        if ((result as { count?: number }).count === 0) ctx.versionConflict = true
        return result
    }
    try {
        return await query(guarded)
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') ctx.versionConflict = true
        throw error
    }
}

const prismaClientSingleton = () => {
    // Outside an API request every hook is a pass-through, so the UI is unaffected.
    return new PrismaClient().$extends({
        name: 'rest-api-context',
        query: {
            $allModels: {
                create: onCreate,
                createMany: onCreateMany,
                update: (params: unknown) => onUpdate(params, false),
                updateMany: (params: unknown) => onUpdate(params, true),
            },
        },
    } as never)
}

declare global {
    var prisma: undefined | PrismaClient
}

// A query-only extension leaves every model and transaction type unchanged, so the
// plain client type keeps existing `Prisma.TransactionClient` call sites valid.
export const db: PrismaClient = globalThis.prisma ?? (prismaClientSingleton() as unknown as PrismaClient)

if (process.env.NODE_ENV !== 'production') globalThis.prisma = db
