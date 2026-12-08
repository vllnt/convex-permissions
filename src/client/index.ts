/**
 * Typed client for the `@vllnt/convex-permissions` Convex component: stored,
 * runtime-editable roles, wildcard grants, and scoped multi-tenant checks.
 *
 * @see https://oss.vllnt.com/packages/convex-permissions
 * @packageDocumentation
 */
// eslint-disable-next-line simple-import-sort/imports -- the package TSDoc sits on this import, which the .d.ts drops; sorting would copy it into the published .d.ts
import { ConvexError } from "convex/values";
import type {
  FunctionArgs,
  FunctionReference,
  FunctionReturnType,
} from "convex/server";

// eslint-disable-next-line unicorn/prevent-abbreviations -- published name; renaming it would break importers, so it waits for the next major
import type { RoleDoc } from "./types.js";

// eslint-disable-next-line write-good-comments/write-good-comments -- this TSDoc ships in the published .d.ts, which this change keeps identical; rewording waits for the next major
/**
 * The component's function references, as exposed on the host via
 * `components.permissions`. Hand-written so the client typechecks without the
 * component's generated code — the host supplies the mounted ref. Optional
 * args also accept `undefined` (for `exactOptionalPropertyTypes`): Convex drops
 * object fields whose value is `undefined`, so it is the same as omitting them.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- the interface is emitted into the published .d.ts; a type alias would drop declaration merging for consumers
export interface PermissionsComponent {
  mutations: {
    assign: FunctionReference<
      "mutation",
      "internal",
      { role: string; scopeRef?: string | undefined; subjectRef: string },
      boolean
    >;
    defineRole: FunctionReference<
      "mutation",
      "internal",
      { description?: string | undefined; grants: string[]; name: string },
      null
    >;
    removeRole: FunctionReference<
      "mutation",
      "internal",
      { name: string },
      boolean
    >;
    revoke: FunctionReference<
      "mutation",
      "internal",
      { role: string; scopeRef?: string | undefined; subjectRef: string },
      boolean
    >;
  };
  queries: {
    check: FunctionReference<
      "query",
      "internal",
      { action: string; scopeRef?: string | undefined; subjectRef: string },
      boolean
    >;
    listRoles: FunctionReference<
      "query",
      "internal",
      Record<string, never>,
      RoleDoc[]
    >;
    permissionsFor: FunctionReference<
      "query",
      "internal",
      { scopeRef?: string | undefined; subjectRef: string },
      string[]
    >;
    rolesFor: FunctionReference<
      "query",
      "internal",
      { scopeRef?: string | undefined; subjectRef: string },
      string[]
    >;
  };
}

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- interface vs type alias is part of the emitted .d.ts, which stays identical
interface RunQueryCtx {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- the type parameter name is emitted into the published .d.ts; renaming waits for the next major
  runQuery<Q extends FunctionReference<"query", "internal">>(
    reference: Q,
    args: FunctionArgs<Q>,
  ): Promise<FunctionReturnType<Q>>;
}

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- interface vs type alias is part of the emitted .d.ts, which stays identical
interface RunMutationCtx {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- the type parameter name is emitted into the published .d.ts; renaming waits for the next major
  runMutation<M extends FunctionReference<"mutation", "internal">>(
    reference: M,
    args: FunctionArgs<M>,
  ): Promise<FunctionReturnType<M>>;
}

/** Structured payload thrown by `Permissions.require` on an authorization failure. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- the interface is emitted into the published .d.ts; a type alias would drop declaration merging for consumers
export interface PermissionDenied {
  action: string;
  code: "FORBIDDEN";
  scopeRef?: string | undefined;
  subjectRef: string;
}

/**
 * Consumer-facing client for the permissions component. Construct with the
 * mounted component ref, then call from host queries / mutations. The host owns
 * auth — it resolves identity and passes an opaque `subjectRef` in. Generic over
 * the host's role + action unions so checks are typed end to end.
 *
 * @example
 * ```ts
 * type Role = "admin" | "editor" | "viewer";
 * type Action = "doc.read" | "doc.edit" | "doc.delete";
 * const permissions = new Permissions<Role, Action>(components.permissions);
 * await permissions.require(ctx, { subjectRef: userId, action: "doc.edit" });
 * ```
 */
export class Permissions<
  TRole extends string = string,
  TAction extends string = string,
> {
  /** @param component The mounted component reference, `components.permissions`. */
  constructor(private readonly component: PermissionsComponent) {}

  // eslint-disable-next-line write-good-comments/write-good-comments -- this TSDoc ships in the published .d.ts, which this change keeps identical; rewording waits for the next major
  /**
   * Create or update a role definition (upsert by name). An update replaces the
   * grants and description; an unchanged role writes nothing.
   *
   * At most 256 grants of at most 256 characters and a description of at most
   * 1024 characters (UTF-16 code units). A role stored over these limits can be
   * updated as long as its grant count and description length each stay within
   * the larger of the limit and the stored value, and it adds no new grant over
   * 256 characters (a stored one may be kept, at most as many times).
   *
   * @throws Error `role name must match /^[A-Za-z0-9_.:-]{1,128}$/`,
   * `grant must be a non-empty string`, `a role may have at most 256 grants`,
   * `grant must be at most 256 characters`, or
   * `description must be at most 1024 characters`.
   */
  defineRole(
    ctx: RunMutationCtx,
    role: {
      description?: string | undefined;
      grants: readonly (string | TAction)[];
      name: TRole;
    },
  ): Promise<null> {
    return ctx.runMutation(this.component.mutations.defineRole, {
      grants: [...role.grants],
      name: role.name,
      ...(role.description === undefined
        ? {}
        : { description: role.description }),
    });
  }

  /**
   * Delete a role definition. Resolves true if a role was removed. Existing
   * assignments of the role are kept and apply again if the name is redefined.
   */
  removeRole(ctx: RunMutationCtx, name: TRole): Promise<boolean> {
    return ctx.runMutation(this.component.mutations.removeRole, { name });
  }

  /**
   * Assign a role to a subject, globally or in `scopeRef`. Resolves true if newly
   * created. Does not require the role to be defined.
   *
   * @throws Error `<subjectRef|role|scopeRef> must match /^[A-Za-z0-9_.:-]{1,128}$/`.
   */
  assign(
    ctx: RunMutationCtx,
    args: { role: TRole; scopeRef?: string | undefined; subjectRef: string },
  ): Promise<boolean> {
    return ctx.runMutation(this.component.mutations.assign, args);
  }

  // eslint-disable-next-line write-good-comments/write-good-comments -- this TSDoc ships in the published .d.ts, which this change keeps identical; rewording waits for the next major
  /**
   * Remove the assignment that matches subject, role, and scope exactly. Resolves
   * true if one was removed. Never validates its arguments.
   */
  revoke(
    ctx: RunMutationCtx,
    args: { role: TRole; scopeRef?: string | undefined; subjectRef: string },
  ): Promise<boolean> {
    return ctx.runMutation(this.component.mutations.revoke, args);
  }

  /**
   * Is the subject authorized to perform the action? Default-deny; an empty action
   * is always denied. An unscoped check considers only global assignments.
   */
  check(
    ctx: RunQueryCtx,
    args: {
      action: TAction;
      scopeRef?: string | undefined;
      subjectRef: string;
    },
  ): Promise<boolean> {
    return ctx.runQuery(this.component.queries.check, args);
  }

  /**
   * Enforce an action. Throws `ConvexError<PermissionDenied>` when the subject is
   * not authorized — the host can map this to a 403.
   */
  async require(
    ctx: RunQueryCtx,
    args: {
      action: TAction;
      scopeRef?: string | undefined;
      subjectRef: string;
    },
  ): Promise<void> {
    const allowed = await this.check(ctx, args);
    if (!allowed) {
      // `ConvexError` data must be a Convex `Value`; an inline object literal
      // satisfies that (a named interface would not, lacking an index signature).
      // The shape matches `PermissionDenied`, which consumers use to type catches.
      throw new ConvexError({
        code: "FORBIDDEN",
        subjectRef: args.subjectRef,
        // eslint-disable-next-line perfectionist/sort-objects -- ConvexError serializes this object into error.message, so key order is visible to callers
        action: args.action,
        scopeRef: args.scopeRef,
      });
    }
  }

  /** Role names the subject holds in the optional scope (sorted). */
  rolesFor(
    ctx: RunQueryCtx,
    args: { scopeRef?: string | undefined; subjectRef: string },
  ): Promise<string[]> {
    return ctx.runQuery(this.component.queries.rolesFor, args);
  }

  /** Distinct grants the subject has in the optional scope (sorted). */
  permissionsFor(
    ctx: RunQueryCtx,
    args: { scopeRef?: string | undefined; subjectRef: string },
  ): Promise<string[]> {
    return ctx.runQuery(this.component.queries.permissionsFor, args);
  }

  /** All role definitions, in one unpaginated query. */
  listRoles(ctx: RunQueryCtx): Promise<RoleDoc[]> {
    return ctx.runQuery(this.component.queries.listRoles, {});
  }
}

// eslint-disable-next-line unicorn/prefer-export-from -- the re-export form is emitted into the published .d.ts; changing it waits for the next major
export type { RoleDoc };
