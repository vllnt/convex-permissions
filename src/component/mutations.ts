import { v } from "convex/values";

import {
  assertGrant,
  assertRoleLimits,
  assertToken,
  sameGrants,
} from "../shared.js";

import { mutation } from "./_generated/server.js";

/** Create or update a role definition (upsert by name). Idempotent. */
export const defineRole = mutation({
  args: {
    name: v.string(),
    // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
    grants: v.array(v.string()),
    // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertToken("role name", args.name);
    args.grants.forEach(assertGrant);
    const existing = await ctx.db
      .query("roles")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .unique();
    assertRoleLimits(args.grants, args.description, existing);
    if (existing === null) {
      await ctx.db.insert("roles", {
        grants: args.grants,
        name: args.name,
        ...(args.description === undefined
          ? {}
          : { description: args.description }),
        updatedAt: Date.now(),
      });
    } else if (
      existing.description !== args.description ||
      !sameGrants(existing.grants, args.grants)
    ) {
      await ctx.db.patch("roles", existing._id, {
        description: args.description,
        grants: args.grants,
        updatedAt: Date.now(),
      });
    }
    return null;
  },
  returns: v.null(),
});

/** Delete a role definition. Returns true if a role was removed. */
export const removeRole = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("roles")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .unique();
    if (existing === null) {
      return false;
    }
    await ctx.db.delete("roles", existing._id);
    return true;
  },
  returns: v.boolean(),
});

/** Assign a role to a subject, optionally scoped. Returns true if newly created. */
export const assign = mutation({
  args: {
    /* eslint-disable perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; a one-line disable cannot hold this order because perfectionist pins disabled members */
    subjectRef: v.string(),
    role: v.string(),
    scopeRef: v.optional(v.string()),
    /* eslint-enable perfectionist/sort-objects */
  },
  handler: async (ctx, args) => {
    assertToken("subjectRef", args.subjectRef);
    assertToken("role", args.role);
    if (args.scopeRef !== undefined) {
      assertToken("scopeRef", args.scopeRef);
    }
    const existing = await ctx.db
      .query("assignments")
      .withIndex("by_subject_role_scope", (q) =>
        q
          .eq("subjectRef", args.subjectRef)
          .eq("role", args.role)
          .eq("scopeRef", args.scopeRef),
      )
      .unique();
    if (existing !== null) {
      return false;
    }
    await ctx.db.insert("assignments", {
      role: args.role,
      subjectRef: args.subjectRef,
      ...(args.scopeRef === undefined ? {} : { scopeRef: args.scopeRef }),
      createdAt: Date.now(),
    });
    return true;
  },
  returns: v.boolean(),
});

// eslint-disable-next-line write-good-comments/write-good-comments -- this TSDoc ships in the published .d.ts, which this change keeps identical; rewording waits for the next major
/**
 * Remove a role assignment. Returns true if an assignment was removed. Refs are
 * matched exactly and deliberately not validated, so rows stored before
 * validation tightened can still be revoked.
 */
export const revoke = mutation({
  args: {
    /* eslint-disable perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; a one-line disable cannot hold this order because perfectionist pins disabled members */
    subjectRef: v.string(),
    role: v.string(),
    scopeRef: v.optional(v.string()),
    /* eslint-enable perfectionist/sort-objects */
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("assignments")
      .withIndex("by_subject_role_scope", (q) =>
        q
          .eq("subjectRef", args.subjectRef)
          .eq("role", args.role)
          .eq("scopeRef", args.scopeRef),
      )
      .unique();
    if (existing === null) {
      return false;
    }
    await ctx.db.delete("assignments", existing._id);
    return true;
  },
  returns: v.boolean(),
});
