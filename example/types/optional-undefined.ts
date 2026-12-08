// Type-level test, never run. `pnpm typecheck:test` type-checks it twice: with
// `exactOptionalPropertyTypes` on (tsconfig.exact.json) and off (tsconfig.loose.json).
// A `string | undefined` variable must be accepted as `scopeRef` and `description`.
import type { GenericDataModel, GenericMutationCtx } from "convex/server";

import {
  type PermissionDenied,
  Permissions,
  type PermissionsComponent,
} from "../../src/client";
import type { ComponentApi } from "../../src/component/_generated/component";

declare const mounted: ComponentApi;
declare const ctx: GenericMutationCtx<GenericDataModel>;
declare const scopeRef: string | undefined;
declare const description: string | undefined;

// The generated component API still satisfies the client's contract.
const component: PermissionsComponent = mounted;
const permissions = new Permissions<"editor", "doc.edit">(component);

export async function writesAcceptMaybeUndefined(): Promise<
  readonly [null, boolean, boolean]
> {
  const defined: null = await permissions.defineRole(ctx, {
    description,
    grants: ["doc.edit"],
    name: "editor",
  });
  const created: boolean = await permissions.assign(ctx, {
    role: "editor",
    scopeRef,
    subjectRef: "u1",
  });
  const removed: boolean = await permissions.revoke(ctx, {
    role: "editor",
    scopeRef,
    subjectRef: "u1",
  });
  return [defined, created, removed];
}

export async function readsAcceptMaybeUndefined(): Promise<
  readonly [boolean, string[], string[]]
> {
  const allowed: boolean = await permissions.check(ctx, {
    action: "doc.edit",
    scopeRef,
    subjectRef: "u1",
  });
  await permissions.require(ctx, {
    action: "doc.edit",
    scopeRef,
    subjectRef: "u1",
  });
  const roles: string[] = await permissions.rolesFor(ctx, {
    scopeRef,
    subjectRef: "u1",
  });
  const grants: string[] = await permissions.permissionsFor(ctx, {
    scopeRef,
    subjectRef: "u1",
  });
  return [allowed, roles, grants];
}

export const denied: PermissionDenied = {
  action: "doc.edit",
  code: "FORBIDDEN",
  scopeRef,
  subjectRef: "u1",
};
