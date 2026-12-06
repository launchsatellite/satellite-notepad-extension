import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { manifestSchema } from "./manifest-schema.ts";

const manifest: unknown = JSON.parse(readFileSync("satellite-extension.json", "utf8"));

describe("satellite-extension.json", () => {
  it("passes the schema Satellite checks before installing", () => {
    const result = manifestSchema.safeParse(manifest);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it("points every view at a page the build ships", () => {
    const { views } = manifestSchema.parse(manifest);
    for (const view of views) expect(existsSync(view.page), view.page).toBe(true);
  });
});

describe("manifestSchema", () => {
  const good = {
    apiVersion: 1,
    id: "acme.issues",
    name: "Issues",
    version: "1.0.0",
    description: "Issues beside your agents.",
    views: [{ id: "list", title: "Issues", in: "rail", page: "index.html" }],
  };

  it.each([
    ["an unknown field", { ...good, permissions: ["network"] }],
    ["a newer apiVersion", { ...good, apiVersion: 2 }],
    ["an id that is not dotted", { ...good, id: "issues" }],
    ["a page that climbs out", { ...good, views: [{ ...good.views[0], page: "../index.html" }] }],
    ["an absolute page", { ...good, views: [{ ...good.views[0], page: "/index.html" }] }],
    [
      "a title over 24 characters",
      { ...good, views: [{ ...good.views[0], title: "x".repeat(25) }] },
    ],
  ])("refuses %s", (_, candidate) => {
    expect(manifestSchema.safeParse(candidate).success).toBe(false);
  });
});
