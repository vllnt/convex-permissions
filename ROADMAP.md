# Roadmap — convex-permissions

> Role-based access control (RBAC) as a Convex component: runtime-editable roles, wildcard
> grants, scoped multi-tenant checks, and a typed TypeScript client.

**Now:** _between phases — 0.2.0 shipped; follow-ups in Later_
**Last updated:** 2026-11-30

## primitive-decision [DONE 2026-09]

**Goal:** Settle the primitive and where role assignments live.
**Exit criteria:** decision recorded in README. — met.

- [x] primitive-decision.1 A sandboxed Convex component (`app.use()`), not a typed config package, so roles and grants can change at runtime without a redeploy
- [x] primitive-decision.2 Roles and assignments are stored in the component's own `roles` and `assignments` tables, keyed by opaque host refs
- [x] primitive-decision.3 Scope boundary: a decision engine only; no resource listing, no ReBAC, no ABAC policies

## rbac-core [DONE 2026-09, 0.1.0]

**Goal:** Working stored RBAC with a typed client.
**Exit criteria:** `@vllnt/convex-permissions` 0.1.0 published with default-deny checks and 100% `convex-test` coverage. — met.

- [x] rbac-core.1 `Permissions<TRole, TAction>` client typed by the host's role and action unions
- [x] rbac-core.2 `defineRole` / `removeRole` / `assign` / `revoke` mutations and `check` / `require` / `rolesFor` / `permissionsFor` / `listRoles` queries
- [x] rbac-core.3 Wildcard grants (`"doc.*"`, `"*"`) and default-deny
- [x] rbac-core.4 Scoped / multi-tenant assignments through an opaque `scopeRef`
- [x] rbac-core.5 Structured `ConvexError<PermissionDenied>` from `require`

## hardening [DONE 2026-11, 0.2.0]

**Goal:** Bound inputs and make the package readable by coding agents.
**Exit criteria:** `@vllnt/convex-permissions` 0.2.0 published. — met.

- [x] hardening.1 Validate `scopeRef` like `subjectRef`; reject empty grants; always deny an empty action
- [x] hardening.2 Cap role size (256 grants, 256 characters per grant, 1024 characters of description)
- [x] hardening.3 Ship `docs/API.md`, `CHANGELOG.md` and `llms.txt` in the npm package
- [x] hardening.4 Releases from a `vX.Y.Z` tag on `main`, a `@canary` build on every merge

## Later

Not planned for a release yet; each needs a real use case first.

- A query that lists the holders of a role (needs an index on `assignments.role` again)
- Role hierarchy / inheritance (a role that includes another role's grants)
- React `useCan(action)` hook and a `withAuthz()` function wrapper
- Grant / revoke audit log
- ReBAC / relationship tuples (org → folder → doc inheritance)
- Permission-aware listing helpers ("what can X see"), only if a viable indexed pattern emerges
- Policy-coverage linter (assert every action has a grant)
