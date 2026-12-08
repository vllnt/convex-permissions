import { v } from "convex/values";

import { query } from "./_generated/server";
import { permissions } from "./permissions";
import { role } from "./validators";

export const check = query({
  args: {
    action: v.string(),
    scopeRef: v.optional(v.string()),
    subjectRef: v.string(),
  },
  handler: (ctx, args) => permissions.check(ctx, args),
  returns: v.boolean(),
});

export const requireAccess = query({
  args: {
    action: v.string(),
    scopeRef: v.optional(v.string()),
    subjectRef: v.string(),
  },
  handler: async (ctx, args) => {
    await permissions.require(ctx, args);
    return null;
  },
  returns: v.null(),
});

export const rolesFor = query({
  args: { scopeRef: v.optional(v.string()), subjectRef: v.string() },
  handler: (ctx, args) => permissions.rolesFor(ctx, args),
  returns: v.array(v.string()),
});

export const permissionsFor = query({
  args: { scopeRef: v.optional(v.string()), subjectRef: v.string() },
  handler: (ctx, args) => permissions.permissionsFor(ctx, args),
  returns: v.array(v.string()),
});

export const listRoles = query({
  args: {},
  handler: (ctx) => permissions.listRoles(ctx),
  returns: v.array(role),
});
