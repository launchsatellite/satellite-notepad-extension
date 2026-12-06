import { z } from "zod";

const platform = z.enum(["darwin", "win32", "linux"]);

const relativePath = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !path.includes("\\") &&
      !/^[a-zA-Z]:/.test(path) &&
      path.split("/").every((part) => part !== "" && part !== "." && part !== ".."),
    "must be a relative path that stays inside the extension's folder",
  );

const view = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
  title: z.string().trim().min(1).max(24),
  in: z.enum(["rail", "tab"]),
  page: relativePath,
});

const command = z.strictObject({
  command: z.string().min(1),
  args: z.array(z.string()).max(64).default([]),
});

const helper = z.union([
  command,
  z
    .strictObject({
      darwin: command.optional(),
      win32: command.optional(),
      linux: command.optional(),
    })
    .refine((perSystem) => Object.keys(perSystem).length > 0, "names at least one system"),
]);

export const manifestSchema = z.strictObject({
  apiVersion: z.literal(1),
  id: z
    .string()
    .max(64)
    .regex(
      /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/,
      "a lowercase dotted name like acme.issues",
    ),
  name: z.string().trim().min(1).max(24),
  version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/, "semver"),
  description: z.string().trim().min(1).max(140),
  platforms: z.array(platform).min(1).optional(),
  views: z
    .array(view)
    .min(1)
    .refine(
      (views) => new Set(views.map((each) => each.id)).size === views.length,
      "view ids are unique",
    ),
  helper: helper.optional(),
});
