// The `‸` in each snippet of code marks the cursor.

import { expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { CompletionContext } from "@codemirror/autocomplete";
import type { Completion, CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { cairo } from "../dist/index.js";

async function optionsAt(code: string) {
  const pos = code.indexOf("‸");
  const doc = code.slice(0, pos) + code.slice(pos + 1);
  const created = EditorState.create({ doc, selection: { anchor: pos }, extensions: [cairo()] });
  // A busy machine can stop the first parse early, so finish it.
  ensureSyntaxTree(created, doc.length, 5000);
  const state = created.update({}).state;
  const found: { option: Completion; from: number }[] = [];
  for (const source of state.languageDataAt<CompletionSource>("autocomplete", pos)) {
    const result = (await source(new CompletionContext(state, pos, false))) as CompletionResult | null;
    if (result) for (const option of result.options) found.push({ option, from: result.from });
  }
  return { state, pos, found };
}

test("a word is completed after another word and a space", async () => {
  const { state, pos, found } = await optionsAt("fn f() -> bool { return fal‸");
  const typed = found.filter(({ option }) => option.label == "false").map(({ from }) => state.sliceDoc(from, pos));
  expect(typed).toEqual(["fal"]);
});

test("a snippet of several words is offered after its first word", async () => {
  const { found } = await optionsAt("fn f() { let‸");
  expect(found.some(({ option }) => option.label == "let mut")).toBe(true);
});

test("a snippet of several words is still offered while its last word is typed", async () => {
  let { state, pos, found } = await optionsAt("fn f() { let mu‸");
  const match = found.find(({ option, from }) =>
    (option.displayLabel ?? option.label) == "let mut" && option.label.startsWith(state.sliceDoc(from, pos)))!;
  const view = { state, dispatch: (spec: any) => (state = state.update(spec).state) };
  const apply = match.option.apply as Function;
  apply(view, match.option, match.from, pos);
  expect(state.doc.toString().startsWith("fn f() { let mut")).toBe(true);
});
