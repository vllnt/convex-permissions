/** Public TypeScript surface for `@vllnt/convex-permissions`. */

/** A stored role definition, as returned by `Permissions.listRoles`. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions, unicorn/prevent-abbreviations -- published name; renaming it would break importers, so it waits for the next major; the interface is emitted into the published .d.ts; a type alias would drop declaration merging for consumers
export interface RoleDoc {
  _creationTime: number;
  _id: string;
  description?: string;
  grants: string[];
  name: string;
  updatedAt: number;
}
