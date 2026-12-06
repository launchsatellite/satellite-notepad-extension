import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { limits, manifestSchema } from "./manifest-schema.ts";

const file = readFileSync("satellite-extension.json");
const manifest: unknown = JSON.parse(file.toString("utf8"));

describe("satellite-extension.json", () => {
  it("passes the schema Satellite checks before installing", () => {
    expect(file.byteLength).toBeLessThanOrEqual(limits.manifestBytes);
    const result = manifestSchema.safeParse(manifest);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it("points at a square png icon Satellite takes", () => {
    const { icon } = manifestSchema.parse(manifest);
    if (icon === undefined) return;
    const bytes = readFileSync(icon);
    expect(bytes.byteLength).toBeLessThanOrEqual(limits.iconBytes);
    expect(bytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(bytes.toString("latin1", 12, 16)).toBe("IHDR");
    const side = bytes.readUInt32BE(16);
    expect(bytes.readUInt32BE(20)).toBe(side);
    expect(side).toBeGreaterThanOrEqual(64);
    expect(side).toBeLessThanOrEqual(1024);
  });

  it("points every view at a page the build ships", () => {
    const { views } = manifestSchema.parse(manifest);
    for (const view of views) expect(existsSync(view.page), view.page).toBe(true);
  });
});

describe("manifestSchema", () => {
  const view = { id: "list", title: "Issues", in: "rail", page: "index.html" };
  const good = {
    apiVersion: 1,
    id: "acme.issues",
    name: "Issues",
    version: "1.0.0",
    description: "Issues beside your agents.",
    views: [view],
  };

  it.each([
    ["an empty description", { ...good, description: "" }],
    ["a prerelease version", { ...good, version: "2.0.0-beta.1" }],
    ["every platform", { ...good, platforms: ["darwin", "win32", "linux"] }],
    ["a page in a folder", { ...good, views: [{ ...view, page: "views/list.html" }] }],
    ["a helper", { ...good, helper: { command: "node", args: ["helper.js"] } }],
    [
      "a helper per system",
      { ...good, helper: { win32: { command: "bin/helper.exe", args: [] } } },
    ],
  ])("accepts %s", (_, candidate) => {
    expect(manifestSchema.safeParse(candidate).success).toBe(true);
  });

  it.each([
    ["an unknown field", { ...good, permissions: ["network"] }],
    ["a newer apiVersion", { ...good, apiVersion: 2 }],
    ["an id that is not dotted", { ...good, id: "issues" }],
    ["an id part starting with a digit", { ...good, id: "acme.2issues" }],
    ["an id part ending with a dash", { ...good, id: "acme-.issues" }],
    ["an id over 64 characters", { ...good, id: `acme.${"x".repeat(60)}` }],
    ["a name with a space at the end", { ...good, name: "Issues " }],
    ["a name with an invisible character", { ...good, name: "Iss\u200bues" }],
    ["a version that is not semver", { ...good, version: "1.0" }],
    ["a repeated platform", { ...good, platforms: ["linux", "linux"] }],
    ["no views", { ...good, views: [] }],
    [
      "21 views",
      { ...good, views: Array.from({ length: 21 }, (_, i) => ({ ...view, id: `v${i}` })) },
    ],
    ["two views with one id", { ...good, views: [view, view] }],
    ["a view id starting with a digit", { ...good, views: [{ ...view, id: "1list" }] }],
    ["a title over 24 characters", { ...good, views: [{ ...view, title: "x".repeat(25) }] }],
    ["a page that climbs out", { ...good, views: [{ ...view, page: "../index.html" }] }],
    ["an absolute page", { ...good, views: [{ ...view, page: "/index.html" }] }],
    ["a page that is not html", { ...good, views: [{ ...view, page: "index.js" }] }],
    ["a page starting with a dot", { ...good, views: [{ ...view, page: ".hidden.html" }] }],
    ["a page in _satellite", { ...good, views: [{ ...view, page: "_satellite/view.html" }] }],
    ["a helper without args", { ...good, helper: { command: "node" } }],
    ["a helper for no system", { ...good, helper: {} }],
    [
      "a helper for an unknown system",
      { ...good, helper: { freebsd: { command: "x", args: [] } } },
    ],
  ])("refuses %s", (_, candidate) => {
    expect(manifestSchema.safeParse(candidate).success).toBe(false);
  });
});
