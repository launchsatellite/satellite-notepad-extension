// The rules Satellite checks satellite-extension.json against before installing, from its
// src/shared/extensions/manifest.ts. Its plain text check reveals a few more invisible characters
// than this one, and keeps emoji and script joiners.

import { z } from "zod";

export const limits = {
  idChars: 64,
  nameChars: 24,
  titleChars: 24,
  descriptionChars: 140,
  versionChars: 64,
  pageChars: 256,
  iconBytes: 102_400,
  views: 20,
  wordChars: 1000,
  args: 100,
  manifestBytes: 65_536,
};

const label = "[a-z](?:[a-z0-9-]*[a-z0-9])?";
const idPattern = new RegExp(`^${label}(?:\\.${label})+$`);
const viewIdPattern = /^[a-z](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
const semverPattern =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/;
const pageSegment = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const controlCharacter = /\p{Cc}/u;
const hiddenCharacter =
  /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]|(?! )\p{Zs}/u;

function isPlainText(text: string): boolean {
  return text.trim() === text && !hiddenCharacter.test(text);
}

function isFilePath(path: string, ending: string): boolean {
  const segments = path.split("/");
  return (
    path.length <= limits.pageChars &&
    path.endsWith(ending) &&
    segments[0] !== "_satellite" &&
    segments.every((segment) => pageSegment.test(segment))
  );
}

const shownText = (max: number) => z.string().min(1).max(max).refine(isPlainText);
const word = z
  .string()
  .min(1)
  .max(limits.wordChars)
  .refine((text) => !controlCharacter.test(text));
const command = z.strictObject({ command: word, args: z.array(word).max(limits.args) });
const platform = z.enum(["darwin", "win32", "linux"]);
const view = z.strictObject({
  id: z.string().regex(viewIdPattern),
  title: shownText(limits.titleChars),
  in: z.enum(["rail", "tab"]),
  page: z.string().refine((page) => isFilePath(page, ".html")),
});

export const manifestSchema = z.strictObject({
  apiVersion: z.literal(1),
  id: z.string().max(limits.idChars).regex(idPattern),
  name: shownText(limits.nameChars),
  version: z.string().max(limits.versionChars).regex(semverPattern),
  description: z.string().max(limits.descriptionChars).refine(isPlainText),
  icon: z
    .string()
    .refine((path) => isFilePath(path, ".png"))
    .optional(),
  platforms: z
    .array(platform)
    .min(1)
    .max(3)
    .refine((list) => new Set(list).size === list.length)
    .optional(),
  views: z
    .array(view)
    .min(1)
    .max(limits.views)
    .refine((list) => new Set(list.map(({ id }) => id)).size === list.length),
  helper: z
    .union([
      command,
      z
        .strictObject({ darwin: command, win32: command, linux: command })
        .partial()
        .refine((each) => Object.keys(each).length > 0),
    ])
    .optional(),
});
