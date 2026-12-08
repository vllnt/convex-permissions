/** Public TypeScript surface for `@vllnt/convex-permissions`. */

/** A stored role definition, as returned by `Permissions.listRoles`. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions, unicorn/prevent-abbreviations -- published name; renaming it would break importers, so it waits for the next major; the interface is emitted into the published .d.ts; a type alias would drop declaration merging for consumers
export interface RoleDoc {
  _id: string;
  // eslint-disable-next-line perfectionist/sort-interfaces -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  _creationTime: number;
  name: string;
  // eslint-disable-next-line perfectionist/sort-interfaces -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  grants: string[];
  // eslint-disable-next-line perfectionist/sort-interfaces -- member order is emitted into the published .d.ts, which this change keeps identical; reordering waits for the next major
  description?: string;
  updatedAt: number;
}
