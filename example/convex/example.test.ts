import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";

import mutationsSource from "../../src/component/mutations.ts?raw";
import queriesSource from "../../src/component/queries.ts?raw";
import schemaSource from "../../src/component/schema.ts?raw";
import { register } from "../../src/test";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

function setup() {
  const t = convexTest(schema, modules);
  register(t);
  return t;
}

describe("roles", () => {
  test("defineRole upserts (insert then patch) and listRoles reflects it", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      description: "Editors",
      grants: ["doc.read", "doc.edit"],
      name: "editor",
    });
    let roles = await t.query(api.queries.listRoles, {});
    expect(roles).toHaveLength(1);
    expect(roles[0]?.grants).toEqual(["doc.read", "doc.edit"]);
    expect(roles[0]?.description).toBe("Editors");

    // Re-defining the same role patches it in place (no duplicate row).
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read"],
      name: "editor",
    });
    roles = await t.query(api.queries.listRoles, {});
    expect(roles).toHaveLength(1);
    expect(roles[0]?.grants).toEqual(["doc.read"]);
  });

  test("removeRole returns true when present, false when absent", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read"],
      name: "viewer",
    });
    expect(await t.mutation(api.mutations.removeRole, { name: "viewer" })).toBe(
      true,
    );
    expect(await t.mutation(api.mutations.removeRole, { name: "viewer" })).toBe(
      false,
    );
  });

  test("an assignment to a removed role confers no grants", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read"],
      name: "viewer",
    });
    await t.mutation(api.mutations.assign, {
      role: "viewer",
      subjectRef: "u1",
    });
    await t.mutation(api.mutations.removeRole, { name: "viewer" });

    expect(
      await t.query(api.queries.permissionsFor, { subjectRef: "u1" }),
    ).toEqual([]);
    expect(
      await t.query(api.queries.check, {
        action: "doc.read",
        subjectRef: "u1",
      }),
    ).toBe(false);
  });

  test("rejects an invalid role name (boundary validation)", async () => {
    const t = setup();
    await expect(
      t.mutation(api.mutations.defineRole, { grants: [], name: "bad name!" }),
    ).rejects.toThrow(/role name must match/);
  });
});

describe("assignments + check", () => {
  test("assign is idempotent (true then false); check honors exact grants", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read", "doc.edit"],
      name: "editor",
    });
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

    expect(
      await t.query(api.queries.check, {
        action: "doc.edit",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(
      await t.query(api.queries.check, {
        action: "doc.delete",
        subjectRef: "u1",
      }),
    ).toBe(false);
  });

  test("default-deny for an unknown subject", async () => {
    const t = setup();
    expect(
      await t.query(api.queries.check, {
        action: "doc.read",
        subjectRef: "nobody",
      }),
    ).toBe(false);
  });

  test("rejects an invalid subjectRef on assign (boundary validation)", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "editor",
    });
    await expect(
      t.mutation(api.mutations.assign, {
        role: "editor",
        subjectRef: "bad ref!",
      }),
    ).rejects.toThrow(/subjectRef must match/);
  });

  test("wildcard grants: prefix hit/miss and global", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.*"],
      name: "docs",
    });
    await t.mutation(api.mutations.defineRole, {
      grants: ["*"],
      name: "admin",
    });
    await t.mutation(api.mutations.assign, { role: "docs", subjectRef: "d" });
    await t.mutation(api.mutations.assign, { role: "admin", subjectRef: "a" });

    expect(
      await t.query(api.queries.check, { action: "doc.read", subjectRef: "d" }),
    ).toBe(true);
    expect(
      await t.query(api.queries.check, { action: "img.view", subjectRef: "d" }),
    ).toBe(false);
    expect(
      await t.query(api.queries.check, {
        action: "anything.here",
        subjectRef: "a",
      }),
    ).toBe(true);
  });

  test("revoke removes access (true then false)", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "editor",
    });
    await t.mutation(api.mutations.assign, {
      role: "editor",
      subjectRef: "u1",
    });
    expect(
      await t.mutation(api.mutations.revoke, {
        role: "editor",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(
      await t.mutation(api.mutations.revoke, {
        role: "editor",
        subjectRef: "u1",
      }),
    ).toBe(false);
    expect(
      await t.query(api.queries.check, {
        action: "doc.edit",
        subjectRef: "u1",
      }),
    ).toBe(false);
  });
});

describe("scoped (multi-tenant) roles", () => {
  test("scoped assignment applies only in-scope; global applies everywhere", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "editor",
    });
    await t.mutation(api.mutations.defineRole, {
      grants: ["*"],
      name: "admin",
    });
    await t.mutation(api.mutations.assign, {
      role: "editor",
      scopeRef: "orgA",
      subjectRef: "u1",
    });
    await t.mutation(api.mutations.assign, { role: "admin", subjectRef: "u2" });

    // In-scope grant.
    expect(
      await t.query(api.queries.check, {
        action: "doc.edit",
        scopeRef: "orgA",
        subjectRef: "u1",
      }),
    ).toBe(true);
    // Out-of-scope: scoped assignment excluded.
    expect(
      await t.query(api.queries.check, {
        action: "doc.edit",
        scopeRef: "orgB",
        subjectRef: "u1",
      }),
    ).toBe(false);
    // Unscoped check: scoped assignment also excluded.
    expect(
      await t.query(api.queries.check, {
        action: "doc.edit",
        subjectRef: "u1",
      }),
    ).toBe(false);
    // Global assignment applies in any scope.
    expect(
      await t.query(api.queries.check, {
        action: "doc.edit",
        scopeRef: "orgB",
        subjectRef: "u2",
      }),
    ).toBe(true);
  });

  test("scope reads combine global and matching roles without leaking other scopes", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["profile.read"],
      name: "global",
    });
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "alpha",
    });
    await t.mutation(api.mutations.defineRole, {
      grants: ["billing.read"],
      name: "beta",
    });
    await t.mutation(api.mutations.assign, {
      role: "global",
      subjectRef: "u1",
    });
    await t.mutation(api.mutations.assign, {
      role: "alpha",
      scopeRef: "orgA",
      subjectRef: "u1",
    });
    await t.mutation(api.mutations.assign, {
      role: "beta",
      scopeRef: "orgB",
      subjectRef: "u1",
    });

    expect(
      await t.query(api.queries.rolesFor, {
        scopeRef: "orgA",
        subjectRef: "u1",
      }),
    ).toEqual(["alpha", "global"]);
    expect(
      await t.query(api.queries.permissionsFor, {
        scopeRef: "orgA",
        subjectRef: "u1",
      }),
    ).toEqual(["doc.edit", "profile.read"]);
    expect(
      await t.query(api.queries.check, {
        action: "billing.read",
        scopeRef: "orgA",
        subjectRef: "u1",
      }),
    ).toBe(false);
    expect(await t.query(api.queries.rolesFor, { subjectRef: "u1" })).toEqual([
      "global",
    ]);
  });
});

describe("introspection", () => {
  test("rolesFor + permissionsFor (dedup + sort); empty for unknown subject", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read", "doc.edit"],
      name: "editor",
    });
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.read"],
      name: "viewer",
    });
    await t.mutation(api.mutations.defineRole, {
      grants: ["x"],
      name: "ghost",
    }); // defined, never assigned
    await t.mutation(api.mutations.assign, {
      role: "editor",
      subjectRef: "u1",
    });
    await t.mutation(api.mutations.assign, {
      role: "viewer",
      subjectRef: "u1",
    });

    expect(await t.query(api.queries.rolesFor, { subjectRef: "u1" })).toEqual([
      "editor",
      "viewer",
    ]);
    expect(
      await t.query(api.queries.permissionsFor, { subjectRef: "u1" }),
    ).toEqual(["doc.edit", "doc.read"]);
    expect(
      await t.query(api.queries.permissionsFor, { subjectRef: "nobody" }),
    ).toEqual([]);
  });
});

describe("require", () => {
  test("require resolves when allowed, throws ConvexError(FORBIDDEN) when denied", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "editor",
    });
    await t.mutation(api.mutations.assign, {
      role: "editor",
      subjectRef: "u1",
    });

    await expect(
      t.query(api.queries.requireAccess, {
        action: "doc.edit",
        subjectRef: "u1",
      }),
    ).resolves.toBeNull();
    await expect(
      t.query(api.queries.requireAccess, {
        action: "doc.delete",
        subjectRef: "u1",
      }),
    ).rejects.toThrow();
  });
});

describe("authorization hardening", () => {
  test("defineRole rejects an empty grant (cannot widen via empty string)", async () => {
    const t = setup();
    await expect(
      t.mutation(api.mutations.defineRole, {
        grants: ["doc.read", ""],
        name: "editor",
      }),
    ).rejects.toThrow(/grant must be a non-empty string/);
    expect(await t.query(api.queries.listRoles, {})).toEqual([]);
  });

  test("check denies an empty action, even for a global wildcard holder", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["*"],
      name: "admin",
    });
    await t.mutation(api.mutations.assign, { role: "admin", subjectRef: "a" });
    expect(
      await t.query(api.queries.check, { action: "", subjectRef: "a" }),
    ).toBe(false);
    expect(
      await t.query(api.queries.check, { action: "x", subjectRef: "a" }),
    ).toBe(true);
  });

  test("assign rejects an empty or malformed scopeRef instead of creating a stray scope", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "editor",
    });
    for (const scopeRef of ["", "bad scope!"]) {
      await expect(
        t.mutation(api.mutations.assign, {
          role: "editor",
          scopeRef,
          subjectRef: "u1",
        }),
      ).rejects.toThrow(/scopeRef must match/);
    }
    expect(
      await t.query(api.queries.rolesFor, { scopeRef: "", subjectRef: "u1" }),
    ).toEqual([]);
  });

  test("wildcards only widen by the documented forms", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc*", "*.read", "doc.*"],
      name: "odd",
    });
    await t.mutation(api.mutations.assign, { role: "odd", subjectRef: "u1" });
    const allowed = async (action: string) =>
      t.query(api.queries.check, { action, subjectRef: "u1" });
    expect(await allowed("doc.edit")).toBe(true); // doc.*
    expect(await allowed("docs.edit")).toBe(false); // not a prefix of "doc."
    expect(await allowed("doc")).toBe(false);
    expect(await allowed("img.read")).toBe(false); // "*.read" is literal
    expect(await allowed("docx")).toBe(false); // "doc*" is literal
  });

  test("results never cross subjects or scopes; revoke matches exactly", async () => {
    const t = setup();
    await t.mutation(api.mutations.defineRole, {
      grants: ["doc.edit"],
      name: "editor",
    });
    await t.mutation(api.mutations.assign, {
      role: "editor",
      scopeRef: "org",
      subjectRef: "u1",
    });
    await t.mutation(api.mutations.assign, {
      role: "editor",
      subjectRef: "u1",
    });

    const can = (subjectRef: string, scopeRef?: string) =>
      t.query(api.queries.check, {
        action: "doc.edit",
        subjectRef,
        ...(scopeRef === undefined ? {} : { scopeRef }),
      });
    // Look-alike subjects and scopes are distinct.
    expect(await can("u", "org")).toBe(false);
    expect(await can("u10", "org")).toBe(false);
    expect(await can("U1", "org")).toBe(false);
    expect(await can("u1:x", "org")).toBe(false);

    // Revoking the global row leaves the scoped one, and the reverse.
    expect(
      await t.mutation(api.mutations.revoke, {
        role: "editor",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(await can("u1")).toBe(false);
    expect(await can("u1", "org")).toBe(true);
    expect(await can("u1", "org2")).toBe(false);
    expect(
      await t.mutation(api.mutations.revoke, {
        role: "editor",
        scopeRef: "org2",
        subjectRef: "u1",
      }),
    ).toBe(false);
    expect(
      await t.mutation(api.mutations.revoke, {
        role: "editor",
        scopeRef: "org",
        subjectRef: "u1",
      }),
    ).toBe(true);
    expect(await can("u1", "org")).toBe(false);
  });
});

describe("cost", () => {
  test("re-defining an unchanged role writes nothing; a real change patches", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      vi.setSystemTime(1000);
      await t.mutation(api.mutations.defineRole, {
        description: "Editors",
        grants: ["doc.read", "doc.edit"],
        name: "editor",
      });
      vi.setSystemTime(2000);
      await t.mutation(api.mutations.defineRole, {
        description: "Editors",
        grants: ["doc.read", "doc.edit"],
        name: "editor",
      });
      let roles = await t.query(api.queries.listRoles, {});
      expect(roles[0]?.updatedAt).toBe(1000);

      await t.mutation(api.mutations.defineRole, {
        description: "Editors",
        grants: ["doc.edit", "doc.read"],
        name: "editor",
      });
      roles = await t.query(api.queries.listRoles, {});
      expect(roles[0]?.updatedAt).toBe(2000);
      expect(roles[0]?.grants).toEqual(["doc.edit", "doc.read"]);

      vi.setSystemTime(3000);
      await t.mutation(api.mutations.defineRole, {
        grants: ["doc.edit", "doc.read"],
        name: "editor",
      });
      roles = await t.query(api.queries.listRoles, {});
      expect(roles[0]?.updatedAt).toBe(3000);
      expect(roles[0]?.description).toBeUndefined();

      vi.setSystemTime(4000);
      await t.mutation(api.mutations.defineRole, {
        grants: ["doc.edit"],
        name: "editor",
      });
      roles = await t.query(api.queries.listRoles, {});
      expect(roles[0]?.updatedAt).toBe(4000);
    } finally {
      vi.useRealTimers();
    }
  });

  test("every schema index is read by a query or mutation (no unused index writes)", () => {
    const indexes = [...schemaSource.matchAll(/\.index\("([^"]+)"/gu)].map(
      (m) => m[1],
    );
    expect(indexes.length).toBeGreaterThan(0);
    const code = queriesSource + mutationsSource;
    expect(
      indexes.filter((name) => !code.includes(`"${String(name)}"`)),
    ).toEqual([]);
  });
});
