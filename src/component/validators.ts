import { v } from "convex/values";

/** Public shape of a stored role definition, returned by the `listRoles` query. */
// eslint-disable-next-line unicorn/prevent-abbreviations -- published name; renaming it would break importers, so it waits for the next major
export const roleDoc = v.object({
  _id: v.id("roles"),
  // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  _creationTime: v.number(),
  name: v.string(),
  // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  grants: v.array(v.string()),
  // eslint-disable-next-line perfectionist/sort-objects -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  description: v.optional(v.string()),
  updatedAt: v.number(),
});
