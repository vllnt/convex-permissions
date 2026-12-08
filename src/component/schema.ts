import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Sandboxed tables — the component's own concern only. Subjects, scopes, and
 * actions are opaque host-supplied strings; the component never models the
 * host's domain or reaches into host / sibling tables.
 */
export default defineSchema({
  // Runtime-editable role definitions: a role name → the grants it confers.
  roles: defineTable({
    name: v.string(),
    // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
    grants: v.array(v.string()),
    // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
    description: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_name", ["name"]),

  // Who holds which role, optionally within an opaque scope (multi-tenant).
  // A row with no scopeRef is global (applies in every scope).
  // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  assignments: defineTable({
    /* eslint-disable perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; a one-line disable cannot hold this order because perfectionist pins disabled members */
    subjectRef: v.string(),
    role: v.string(),
    scopeRef: v.optional(v.string()),
    createdAt: v.number(),
    /* eslint-enable perfectionist/sort-objects */
  })
    .index("by_subject_scope", ["subjectRef", "scopeRef"])
    .index("by_subject_role_scope", ["subjectRef", "role", "scopeRef"]),
});
