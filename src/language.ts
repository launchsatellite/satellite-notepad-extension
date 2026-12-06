import { commonmarkLanguage, markdownKeymap } from "@codemirror/lang-markdown";
import { Language, LanguageSupport } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { GFM, type MarkdownParser } from "@lezer/markdown";

// CommonMark with GitHub flavoured markdown, built without markdown() from lang-markdown,
// which always bundles the HTML, CSS and JavaScript languages for HTML inside a note.
const parser = (commonmarkLanguage.parser as MarkdownParser).configure(GFM);
const language = new Language(commonmarkLanguage.data, parser, [], "markdown");

export function notepadMarkdown() {
  // Above the default keymap, so Enter continues a list and falls through everywhere else.
  return new LanguageSupport(language, Prec.high(keymap.of(markdownKeymap)));
}
