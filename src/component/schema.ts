import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Sandboxed tables — the component's own concern only. Subjects, scopes, and
 * actions are opaque host-supplied strings; the component never models the
 * host's domain or reaches into host / sibling tables.
 */
export default defineSchema({
  // Who holds which role, optionally within an opaque scope (multi-tenant).
  // A row with no scopeRef is global (applies in every scope).
  assignments: defineTable({
    createdAt: v.number(),
    role: v.string(),
    scopeRef: v.optional(v.string()),
    subjectRef: v.string(),
  })
    .index("by_subject_scope", ["subjectRef", "scopeRef"])
    .index("by_subject_role_scope", ["subjectRef", "role", "scopeRef"]),

  // Runtime-editable role definitions: a role name → the grants it confers.
  roles: defineTable({
    description: v.optional(v.string()),
    grants: v.array(v.string()),
    name: v.string(),
    updatedAt: v.number(),
  }).index("by_name", ["name"]),
});
