import { componentsGeneric, defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { Permissions } from "../../src/client";
import type { ComponentApi } from "../../src/component/_generated/component";
import { register } from "../../src/test";

import { api } from "./_generated/api";

// A host schema with its own tables and none of the component's: `register` must
// accept the `convexTest` instance a consuming app builds from its own schema.
// `pnpm typecheck:test` type-checks this file.
const hostSchema = defineSchema({
  notes: defineTable({ body: v.string() }),
});
const modules = import.meta.glob("./**/*.ts");

test("register mounts the component on a host-schema convexTest instance", async () => {
  const t = convexTest(hostSchema, modules);
  register(t);

  await t.mutation(api.mutations.defineRole, {
    grants: ["doc.*"],
    name: "editor",
  });
  await t.mutation(api.mutations.assign, { role: "editor", subjectRef: "u1" });
  expect(
    await t.query(api.queries.check, { action: "doc.edit", subjectRef: "u1" }),
  ).toBe(true);

  // The host's own tables keep working next to the component.
  const id = await t.run((ctx) => ctx.db.insert("notes", { body: "hello" }));
  expect(await t.run((ctx) => ctx.db.get(id))).toHaveProperty("body", "hello");
});

test("register mounts the component under a custom name", async () => {
  const t = convexTest(hostSchema, modules);
  register(t);
  register(t, "custom");
  const custom = new Permissions(
    (componentsGeneric() as unknown as { custom: ComponentApi<"custom"> })
      .custom,
  );

  const allowed = await t.mutation(async (ctx) => {
    await custom.defineRole(ctx, { grants: ["doc.read"], name: "viewer" });
    await custom.assign(ctx, { role: "viewer", subjectRef: "u1" });
    return custom.check(ctx, { action: "doc.read", subjectRef: "u1" });
  });
  expect(allowed).toBe(true);

  // Each name is its own mount with its own tables.
  expect(await t.query(api.queries.listRoles, {})).toEqual([]);
});
