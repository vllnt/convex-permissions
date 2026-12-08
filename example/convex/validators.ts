import { v } from "convex/values";

/** A role as the host receives it from `listRoles`: component ids are plain strings here. */
export const role = v.object({
  _creationTime: v.number(),
  _id: v.string(),
  description: v.optional(v.string()),
  grants: v.array(v.string()),
  name: v.string(),
  updatedAt: v.number(),
});
