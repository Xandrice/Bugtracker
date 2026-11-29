import { after } from "next/server";
import { handleApiRequest } from "@/lib/api/handler";
import { apiRoutes } from "@/lib/api/routes";

// REST API for the staff panel. Authentication is a personal access token, not the
// session cookie, so this route is exempt from the sign-in redirect in src/proxy.ts.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handle = (request: Request) => handleApiRequest(request, apiRoutes, { defer: (task) => after(task) });

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
