import { v } from "convex/values";

import { mutation } from "./_generated/server";
import { permissions } from "./permissions";

export const defineRole = mutation({
  args: {
    description: v.optional(v.string()),
    grants: v.array(v.string()),
    name: v.string(),
  },
  handler: (ctx, args) => permissions.defineRole(ctx, args),
  returns: v.null(),
});

export const removeRole = mutation({
  args: { name: v.string() },
  handler: (ctx, args) => permissions.removeRole(ctx, args.name),
  returns: v.boolean(),
});

export const assign = mutation({
  args: {
    role: v.string(),
    scopeRef: v.optional(v.string()),
    subjectRef: v.string(),
  },
  handler: (ctx, args) => permissions.assign(ctx, args),
  returns: v.boolean(),
});

export const revoke = mutation({
  args: {
    role: v.string(),
    scopeRef: v.optional(v.string()),
    subjectRef: v.string(),
  },
  handler: (ctx, args) => permissions.revoke(ctx, args),
  returns: v.boolean(),
});
