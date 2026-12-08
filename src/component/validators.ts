import { v } from "convex/values";

/** Public shape of a stored role definition, returned by the `listRoles` query. */
export const roleDocument = v.object({
  _creationTime: v.number(),
  _id: v.id("roles"),
  description: v.optional(v.string()),
  grants: v.array(v.string()),
  name: v.string(),
  updatedAt: v.number(),
});
