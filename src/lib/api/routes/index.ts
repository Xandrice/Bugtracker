import { buildOpenApi } from "../openapi";
import { route, type RouteDef } from "../router";
import { adminRoutes } from "./admin";
import { coreRoutes } from "./core";
import { issueRoutes } from "./issues";
import { logRoutes } from "./logs";
import { operationsRoutes } from "./operations";
import { staffRoutes } from "./staff";

const appRoutes: RouteDef[] = [...coreRoutes, ...issueRoutes, ...operationsRoutes, ...logRoutes, ...staffRoutes, ...adminRoutes];

let spec: ReturnType<typeof buildOpenApi> | null = null;

export const apiRoutes: RouteDef[] = [
  route({
    method: "GET", path: "/openapi.json", scopes: [], public: true, tag: "Core", summary: "OpenAPI 3.1 document",
    handler: async () => {
      spec ??= buildOpenApi(appRoutes);
      return { body: spec, headers: { "Cache-Control": "public, max-age=300" } };
    },
  }),
  ...appRoutes,
];
