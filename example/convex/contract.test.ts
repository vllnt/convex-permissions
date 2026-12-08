import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";

import {
  type PermissionDenied,
  Permissions,
  type PermissionsComponent,
} from "../../src/client";
import { api as componentApi } from "../../src/component/_generated/api";
import componentSchema from "../../src/component/schema";
import { register } from "../../src/test";

import { api, components } from "./_generated/api";
import schema from "./schema";

// One test per documented promise in README.md and docs/API.md that the other
// suites do not prove directly, each with its failure path.
const modules = import.meta.glob("./**/*.ts");
const componentModules = import.meta.glob("../../src/component/**/*.ts");
const permissions = new Permissions(components.permissions);

function setup() {
  const t = convexTest(schema, modules);
  register(t);
  return t;
}

describe("token pattern", () => {
  const max = "a".repeat(128);
  const tooLong = "a".repeat(129);
  const malformed = ["", tooLong, "bad ref!", "org/1", "u1\n", "é"];

  test("role names may have 128 characters, not 129, and only A-Za-z0-9_.:-", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, { grants: ["x"], name: max });
    await t.mutation(api.mutations.defineRole, {
      grants: ["x"],
      name: "Aa0_.:-",
    });
    for (const name of malformed) {
      await expect(
        t.mutation(api.mutations.defineRole, { grants: ["x"], name }),
      ).rejects.toThrow(
        /role name must match \/\^\[A-Za-z0-9_.:-\]\{1,128\}\$\//,
      );
    }
    const roles = await t.query(api.queries.listRoles, {});
    expect(roles.map((role) => role.name).sort()).toEqual(
      ["Aa0_.:-", max].sort(),
    );
  });

  test("assign accepts 128-character refs and rejects each malformed subjectRef, role, and scopeRef", async () => {
    const t = setup();
    expect(
      await t.mutation(api.mutations.assign, {
        role: max,
        scopeRef: max,
        subjectRef: max,
      }),
    ).toBe(true);
    for (const bad of malformed) {
      await expect(
        t.mutation(api.mutations.assign, { role: "editor", subjectRef: bad }),
      ).rejects.toThrow(/subjectRef must match/);
      await expect(
        t.mutation(api.mutations.assign, { role: bad, subjectRef: "u1" }),
      ).rejects.toThrow(/role must match/);
      await expect(
        t.mutation(api.mutations.assign, {
          role: "editor",
          scopeRef: bad,
          subjectRef: "u1",
        }),
      ).rejects.toThrow(/scopeRef must match/);
    }
    expect(await t.query(api.queries.rolesFor, { subjectRef: "u1" })).toEqual(
      [],
    );
  });

  test("reads never validate refs: malformed refs find nothing and never throw", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["*"],
      name: "admin",
    });
    await t.mutation(api.mutations.assign, { role: "admin", subjectRef: "u1" });
    for (const bad of malformed) {
      expect(
        await t.query(api.queries.check, { action: "x", subjectRef: bad }),
      ).toBe(false);
      expect(await t.query(api.queries.rolesFor, { subjectRef: bad })).toEqual(
        [],
      );
      expect(
        await t.query(api.queries.permissionsFor, { subjectRef: bad }),
      ).toEqual([]);
      // A malformed scope adds nothing; the global admin role still applies.
      expect(
        await t.query(api.queries.check, {
          action: "x",
          scopeRef: bad,
          subjectRef: "u1",
        }),
      ).toBe(true);
      expect(
        await t.mutation(api.mutations.revoke, { role: bad, subjectRef: bad }),
      ).toBe(false);
      expect(await t.mutation(api.mutations.removeRole, { name: bad })).toBe(
        false,
      );
    }
  });
});

describe("assignments", () => {
  test("assign does not require the role; rolesFor lists it and it grants once defined", async () => {
    const t = setup();
    expect(
      await t.mutation(api.mutations.assign, {
        role: "later",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(await t.query(api.queries.rolesFor, { subjectRef: "u1" })).toEqual([
      "later",
    ]);
    expect(
      await t.query(api.queries.permissionsFor, { subjectRef: "u1" }),
    ).toEqual([]);
    expect(
      await t.query(api.queries.check, {
        action: "doc.read",
        subjectRef: "u1",
      }),
    ).toBe(false);

    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read"],
      name: "later",
    });
    expect(
      await t.query(api.queries.check, {
        action: "doc.read",
        subjectRef: "u1",
      }),
    ).toBe(true);
  });

  test("a scoped assign is idempotent and separate from the global one", async () => {
    const t = setup();
    const scoped = { role: "editor", scopeRef: "org", subjectRef: "u1" };
    expect(await t.mutation(api.mutations.assign, scoped)).toBe(true);
    expect(await t.mutation(api.mutations.assign, scoped)).toBe(false);
    expect(
      await t.mutation(api.mutations.assign, {
        role: "editor",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(
      await t.mutation(api.mutations.assign, {
        role: "editor",
        subjectRef: "u1",
      }),
    ).toBe(false);
  });

  test("removeRole keeps assignments; redefining the name grants its new grants", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read"],
      name: "viewer",
    });
    await t.mutation(api.mutations.assign, {
      role: "viewer",
      subjectRef: "u1",
    });
    expect(await t.mutation(api.mutations.removeRole, { name: "viewer" })).toBe(
      true,
    );
    expect(await t.query(api.queries.rolesFor, { subjectRef: "u1" })).toEqual([
      "viewer",
    ]);
    expect(
      await t.query(api.queries.check, {
        action: "doc.read",
        subjectRef: "u1",
      }),
    ).toBe(false);

    await t.mutation(api.mutations.defineRole, {
      grants: ["img.view"],
      name: "viewer",
    });
    expect(
      await t.query(api.queries.check, {
        action: "img.view",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(
      await t.query(api.queries.check, {
        action: "doc.read",
        subjectRef: "u1",
      }),
    ).toBe(false);
  });
});

describe("introspection", () => {
  test("rolesFor is sorted and deduplicated across global and scoped rows; unknown is []", async () => {
    const t = setup();
    await t.mutation(api.mutations.assign, { role: "zeta", subjectRef: "u1" });
    await t.mutation(api.mutations.assign, {
      role: "zeta",
      scopeRef: "org",
      subjectRef: "u1",
    });
    await t.mutation(api.mutations.assign, {
      role: "alpha",
      scopeRef: "org",
      subjectRef: "u1",
    });
    expect(
      await t.query(api.queries.rolesFor, {
        scopeRef: "org",
        subjectRef: "u1",
      }),
    ).toEqual(["alpha", "zeta"]);
    expect(
      await t.query(api.queries.rolesFor, { subjectRef: "nobody" }),
    ).toEqual([]);
  });

  test("permissionsFor returns wildcard grants as stored, not expanded", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.*", "*", "doc.read"],
      name: "r",
    });
    await t.mutation(api.mutations.assign, { role: "r", subjectRef: "u1" });
    expect(
      await t.query(api.queries.permissionsFor, { subjectRef: "u1" }),
    ).toEqual(["*", "doc.*", "doc.read"]);
  });

  test("a prefix wildcard matches nested actions", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.*"],
      name: "docs",
    });
    await t.mutation(api.mutations.assign, { role: "docs", subjectRef: "u1" });
    expect(
      await t.query(api.queries.check, {
        action: "doc.page.edit",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(
      await t.query(api.queries.check, { action: "doc.", subjectRef: "u1" }),
    ).toBe(true);
  });

  test("listRoles returns every role, unpaginated, as RoleDoc; [] when none", async () => {
    const t = setup();
    expect(await t.query(api.queries.listRoles, {})).toEqual([]);
    const names = Array.from(
      { length: 150 },
      (_, index) => `role${String(index)}`,
    );
    for (const name of names) {
      await t.mutation(api.mutations.defineRole, { grants: [name], name });
    }
    await t.mutation(api.mutations.defineRole, {
      description: "D",
      grants: [],
      name: "described",
    });
    const roles = await t.query((ctx) => permissions.listRoles(ctx));
    expect(roles).toHaveLength(151);
    expect(roles.map((role) => role.name).sort()).toEqual(
      [...names, "described"].sort(),
    );
    expect(roles.find((role) => role.name === "described")).toEqual({
      _creationTime: expect.any(Number),
      _id: expect.any(String),
      description: "D",
      grants: [],
      name: "described",
      updatedAt: expect.any(Number),
    });
    expect(Object.keys(roles[0] ?? {}).sort()).toEqual(
      ["_creationTime", "_id", "grants", "name", "updatedAt"].sort(),
    );
  });
});

describe("require", () => {
  test("FORBIDDEN data has code, subjectRef, action, and scopeRef in the host function", async () => {
    const t = setup();
    const caught = (scopeRef?: string) =>
      t.query(async (ctx) => {
        try {
          await permissions.require(ctx, {
            action: "doc.delete",
            scopeRef,
            subjectRef: "u1",
          });
        } catch (error) {
          expect(error).toBeInstanceOf(ConvexError);
          const data = (error as { data: PermissionDenied }).data;
          expect(Object.keys(data).sort()).toEqual([
            "action",
            "code",
            "scopeRef",
            "subjectRef",
          ]);
          return { ...data, scopeRef: data.scopeRef ?? null };
        }
        return null;
      });
    expect(await caught("org")).toEqual({
      action: "doc.delete",
      code: "FORBIDDEN",
      scopeRef: "org",
      subjectRef: "u1",
    });
    expect(await caught()).toEqual({
      action: "doc.delete",
      code: "FORBIDDEN",
      scopeRef: null,
      subjectRef: "u1",
    });
  });

  test("a FORBIDDEN error thrown out of a function keeps its data; an unscoped one drops scopeRef", async () => {
    const t = setup();
    const denied = async (scopeRef?: string) => {
      try {
        await t.query(api.queries.requireAccess, {
          action: "doc.delete",
          subjectRef: "u1",
          ...(scopeRef === undefined ? {} : { scopeRef }),
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ConvexError);
        return (error as ConvexError<Record<string, string>>).data;
      }
      throw new Error("require did not throw");
    };
    expect(await denied("org")).toEqual({
      action: "doc.delete",
      code: "FORBIDDEN",
      scopeRef: "org",
      subjectRef: "u1",
    });
    expect(await denied()).toEqual({
      action: "doc.delete",
      code: "FORBIDDEN",
      subjectRef: "u1",
    });
  });
});

describe("optional args passed as undefined", () => {
  // Projects with `exactOptionalPropertyTypes` pass a `string | undefined` variable;
  // `undefined` must behave like an omitted field, with no difference.
  test("scopeRef: undefined is a global assign, revoke, and an unscoped read", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "editor",
    });
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read"],
      name: "viewer",
    });
    await t.mutation(api.mutations.assign, {
      role: "viewer",
      scopeRef: "org",
      subjectRef: "u1",
    });
    const result = await t.mutation(async (ctx) => {
      const scopeRef = undefined as string | undefined;
      const created = await permissions.assign(ctx, {
        role: "editor",
        scopeRef,
        subjectRef: "u1",
      });
      const duplicate = await permissions.assign(ctx, {
        role: "editor",
        subjectRef: "u1",
      });
      const read = {
        check: await permissions.check(ctx, {
          action: "doc.edit",
          scopeRef,
          subjectRef: "u1",
        }),
        grants: await permissions.permissionsFor(ctx, {
          scopeRef,
          subjectRef: "u1",
        }),
        roles: await permissions.rolesFor(ctx, { scopeRef, subjectRef: "u1" }),
        scopedOnly: await permissions.check(ctx, {
          action: "doc.read",
          scopeRef,
          subjectRef: "u1",
        }),
      };
      await permissions.require(ctx, {
        action: "doc.edit",
        scopeRef,
        subjectRef: "u1",
      });
      const revoked = await permissions.revoke(ctx, {
        role: "editor",
        scopeRef,
        subjectRef: "u1",
      });
      const keptScoped = await permissions.revoke(ctx, {
        role: "viewer",
        scopeRef,
        subjectRef: "u1",
      });
      return { created, duplicate, keptScoped, read, revoked };
    });
    expect(result).toEqual({
      created: true,
      duplicate: false,
      keptScoped: false,
      read: {
        check: true,
        grants: ["doc.edit"],
        roles: ["editor"],
        scopedOnly: false,
      },
      revoked: true,
    });
    expect(await t.query(api.queries.rolesFor, { subjectRef: "u1" })).toEqual(
      [],
    );
    expect(
      await t.query(api.queries.rolesFor, {
        scopeRef: "org",
        subjectRef: "u1",
      }),
    ).toEqual(["viewer"]);
  });

  test("description: undefined is the same as omitting it", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      const define = (description?: string) =>
        t.mutation((ctx) =>
          permissions.defineRole(ctx, {
            description,
            grants: ["x"],
            name: "r",
          }),
        );
      vi.setSystemTime(1000);
      await define();
      let [role] = await t.query(api.queries.listRoles, {});
      expect(role !== undefined && "description" in role).toBe(false);

      vi.setSystemTime(2000);
      await define(); // unchanged: no write
      [role] = await t.query(api.queries.listRoles, {});
      expect(role?.updatedAt).toBe(1000);

      await define("Readers");
      vi.setSystemTime(3000);
      await define(); // removes the stored description
      [role] = await t.query(api.queries.listRoles, {});
      expect(role?.description).toBeUndefined();
      expect(role?.updatedAt).toBe(3000);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("rows stored by 0.1.0 before ref validation", () => {
  // The component runs as the root app so the test can write rows that current
  // `assign` rejects, as a 0.1.0 deployment could have stored them.
  test("reads match them exactly and revoke deletes them", async () => {
    const t = convexTest(componentSchema, componentModules);
    await t.run(async (ctx) => {
      await ctx.db.insert("roles", {
        grants: ["doc.edit"],
        name: "editor",
        updatedAt: 0,
      });
      await ctx.db.insert("assignments", {
        createdAt: 0,
        role: "editor",
        scopeRef: "org/1",
        subjectRef: "u1",
      });
      await ctx.db.insert("assignments", {
        createdAt: 0,
        role: "editor",
        scopeRef: "",
        subjectRef: "u1",
      });
    });
    const legacy = new Permissions(
      componentApi as unknown as PermissionsComponent,
    );
    const can = (scopeRef?: string) =>
      t.query((ctx) =>
        legacy.check(ctx, { action: "doc.edit", scopeRef, subjectRef: "u1" }),
      );
    expect(await can("org/1")).toBe(true);
    expect(await can("")).toBe(true);
    expect(await can()).toBe(false);
    expect(
      await t.query((ctx) =>
        legacy.rolesFor(ctx, { scopeRef: "org/1", subjectRef: "u1" }),
      ),
    ).toEqual(["editor"]);
    await expect(
      t.mutation((ctx) =>
        legacy.assign(ctx, {
          role: "editor",
          scopeRef: "org/1",
          subjectRef: "u1",
        }),
      ),
    ).rejects.toThrow(/scopeRef must match/);

    for (const scopeRef of ["org/1", ""]) {
      const revoke = () =>
        t.mutation((ctx) =>
          legacy.revoke(ctx, { role: "editor", scopeRef, subjectRef: "u1" }),
        );
      expect(await revoke()).toBe(true);
      expect(await revoke()).toBe(false);
      expect(await can(scopeRef)).toBe(false);
    }
  });
});
