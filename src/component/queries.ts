import { v } from "convex/values";

import { anyGrantMatches } from "../shared.js";

import { query, type QueryCtx } from "./_generated/server.js";
// eslint-disable-next-line unicorn/prevent-abbreviations -- published name; renaming it would break importers, so it waits for the next major
import { roleDoc } from "./validators.js";

/** Role names assigned to a subject that apply in the given scope. */
async function applicableRoleNames(
  ctx: QueryCtx,
  subjectRef: string,
  scopeRef: string | undefined,
): Promise<Set<string>> {
  const globalAssignments = await ctx.db
    .query("assignments")
    .withIndex("by_subject_scope", (q) =>
      // eslint-disable-next-line unicorn/no-useless-undefined -- the index range needs an explicit undefined to match only global assignments; omitting it fails typecheck
      q.eq("subjectRef", subjectRef).eq("scopeRef", undefined),
    )
    .collect();
  const scopedAssignments =
    scopeRef === undefined
      ? []
      : await ctx.db
          .query("assignments")
          .withIndex("by_subject_scope", (q) =>
            q.eq("subjectRef", subjectRef).eq("scopeRef", scopeRef),
          )
          .collect();
  const names = new Set<string>();
  for (const assignment of [...globalAssignments, ...scopedAssignments]) {
    names.add(assignment.role);
  }
  return names;
}

/** All grants conferred by a set of role names. */
async function grantsForRoleNames(
  ctx: QueryCtx,
  roleNames: Set<string>,
): Promise<string[]> {
  if (roleNames.size === 0) {
    return [];
  }
  const roles = await Promise.all(
    [...roleNames].map((name) =>
      ctx.db
        .query("roles")
        .withIndex("by_name", (q) => q.eq("name", name))
        .unique(),
    ),
  );
  const grants: string[] = [];
  for (const role of roles) {
    if (role !== null) {
      grants.push(...role.grants);
    }
  }
  return grants;
}

/** Is the subject authorized to perform the action (in the optional scope)? */
export const check = query({
  args: {
    /* eslint-disable perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; a one-line disable cannot hold this order because perfectionist pins disabled members */
    subjectRef: v.string(),
    action: v.string(),
    scopeRef: v.optional(v.string()),
    /* eslint-enable perfectionist/sort-objects */
  },
  handler: async (ctx, args) => {
    const roleNames = await applicableRoleNames(
      ctx,
      args.subjectRef,
      args.scopeRef,
    );
    if (roleNames.size === 0) {
      return false; // default-deny
    }
    const grants = await grantsForRoleNames(ctx, roleNames);
    return anyGrantMatches(grants, args.action);
  },
  returns: v.boolean(),
});

/** Role names a subject holds in the optional scope (sorted). */
export const rolesFor = query({
  // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  args: { subjectRef: v.string(), scopeRef: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const names = await applicableRoleNames(
      ctx,
      args.subjectRef,
      args.scopeRef,
    );
    return [...names].sort();
  },
  returns: v.array(v.string()),
});

/** Distinct grants a subject has in the optional scope (sorted). */
export const permissionsFor = query({
  // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  args: { subjectRef: v.string(), scopeRef: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const names = await applicableRoleNames(
      ctx,
      args.subjectRef,
      args.scopeRef,
    );
    const grants = await grantsForRoleNames(ctx, names);
    return [...new Set(grants)].sort();
  },
  returns: v.array(v.string()),
});

/** All role definitions. */
export const listRoles = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("roles").collect();
  },
  returns: v.array(roleDoc),
});
