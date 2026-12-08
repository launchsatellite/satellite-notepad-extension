import { commonmarkLanguage, markdownKeymap } from "@codemirror/lang-markdown";
import { Language, LanguageSupport } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { GFM, type MarkdownConfig, type MarkdownParser } from "@lezer/markdown";

const equals = 61;
const punctuation = /[\p{P}\p{S}]/u;
const highlightDelimiter = { resolve: "Highlight", mark: "HighlightMark" };

// ==text== marks a highlight, with the flanking rules GFM gives ~~strikethrough~~.
const Highlight: MarkdownConfig = {
  defineNodes: ["Highlight", "HighlightMark"],
  parseInline: [
    {
      name: "Highlight",
      parse(cx, next, pos) {
        if (next !== equals || cx.char(pos + 1) !== equals || cx.char(pos + 2) === equals)
          return -1;
        const before = cx.slice(pos - 1, pos);
        const after = cx.slice(pos + 2, pos + 3);
        const spaceBefore = /\s|^$/.test(before);
        const spaceAfter = /\s|^$/.test(after);
        const markBefore = punctuation.test(before);
        const markAfter = punctuation.test(after);
        return cx.addDelimiter(
          highlightDelimiter,
          pos,
          pos + 2,
          !spaceAfter && (!markAfter || spaceBefore || markBefore),
          !spaceBefore && (!markBefore || spaceAfter || markAfter),
        );
      },
      after: "Emphasis",
    },
  ],
};

// CommonMark with GitHub flavoured markdown, built without markdown() from lang-markdown,
// which always bundles the HTML, CSS and JavaScript languages for HTML inside a note.
const parser = (commonmarkLanguage.parser as MarkdownParser).configure([GFM, Highlight]);
const language = new Language(commonmarkLanguage.data, parser, [], "markdown");

export function notepadMarkdown() {
  // Above the default keymap, so Enter continues a list and falls through everywhere else.
  return new LanguageSupport(language, Prec.high(keymap.of(markdownKeymap)));
}
