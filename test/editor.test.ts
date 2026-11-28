// The grammar tests check the tree. These check what the tree is for: that the
// highlighter tags the right nodes, that new lines are indented inside blocks,
// and that blocks fold.

import { expect, test } from "bun:test";
import { highlightTree, tagHighlighter, tags as t } from "@lezer/highlight";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree, foldable, getIndentation, indentUnit } from "@codemirror/language";
import { cairo, cairoLanguage } from "../dist/index.js";

const probe = tagHighlighter([
  { tag: t.definitionKeyword, class: "definition" },
  { tag: t.moduleKeyword, class: "module" },
  { tag: t.controlKeyword, class: "control" },
  { tag: t.modifier, class: "modifier" },
  { tag: t.operatorKeyword, class: "operatorKeyword" },
  { tag: t.self, class: "self" },
  { tag: t.integer, class: "number" },
  { tag: t.special(t.string), class: "shortString" },
  { tag: t.string, class: "string" },
  { tag: t.lineComment, class: "comment" },
  { tag: t.bool, class: "bool" },
  { tag: t.namespace, class: "namespace" },
  { tag: t.function(t.definition(t.variableName)), class: "defFunction" },
  { tag: t.definition(t.variableName), class: "defVariable" },
  { tag: t.function(t.propertyName), class: "method" },
  { tag: t.function(t.variableName), class: "call" },
  { tag: t.variableName, class: "variable" },
  { tag: t.definition(t.typeName), class: "defType" },
  { tag: t.typeName, class: "type" },
  { tag: t.definition(t.propertyName), class: "defProperty" },
  { tag: t.propertyName, class: "property" },
  { tag: t.macroName, class: "macro" },
  { tag: t.arithmeticOperator, class: "arith" },
  { tag: t.compareOperator, class: "compare" },
  { tag: t.operator, class: "operator" },
  { tag: t.meta, class: "meta" },
]);

function classes(code: string) {
  const tree = cairoLanguage.parser.parse(code);
  const found: { [text: string]: string } = {};
  highlightTree(tree, probe, (from, to, cls) => {
    found[code.slice(from, to)] = cls;
  });
  return found;
}

function stateFor(doc: string) {
  // Cairo code is indented with 4 spaces, as scarb fmt writes it.
  const created = EditorState.create({ doc, extensions: [cairo(), indentUnit.of("    ")] });
  ensureSyntaxTree(created, doc.length, 5000);
  return created.update({}).state;
}

test("keywords, literals and comments are highlighted", () => {
  const found = classes(
    "// note\nuse core::dict;\npub fn f(ref arr: Array<u32>) -> bool {\n" +
      "  let mut x = 'abc';\n  let s = \"hi\";\n  if x == 5_u8 { return true; }\n  false\n}"
  );
  expect(found["// note"]).toBe("comment");
  expect(found["use"]).toBe("module");
  expect(found["core"]).toBe("namespace");
  expect(found["pub"]).toBe("modifier");
  expect(found["fn"]).toBe("definition");
  expect(found["ref"]).toBe("operatorKeyword");
  expect(found["let"]).toBe("definition");
  expect(found["mut"]).toBe("modifier");
  expect(found["'abc'"]).toBe("shortString");
  expect(found['"hi"']).toBe("string");
  expect(found["if"]).toBe("control");
  expect(found["5_u8"]).toBe("number");
  expect(found["true"]).toBe("bool");
  expect(found["=="]).toBe("compare");
});

test("definitions, calls, types and macros are highlighted", () => {
  const found = classes(
    "#[derive(Drop)]\nstruct Player { health: u32 }\nimpl PlayerImpl of PlayerTrait {\n" +
      "  fn heal(ref self: Player, amount: u32) {\n    self.health += double(amount);\n" +
      "    let xs = array![1];\n    xs.append(@amount);\n  }\n}"
  );
  expect(found["derive"]).toContain("meta");
  expect(found["Player"]).toBe("type");
  expect(found["health"]).toBe("property");
  expect(found["u32"]).toBe("type");
  expect(found["impl"]).toBe("definition");
  expect(found["of"]).toBe("definition");
  expect(found["PlayerImpl"]).toBe("defType");
  expect(found["PlayerTrait"]).toBe("type");
  expect(found["heal"]).toBe("defFunction");
  expect(found["self"]).toBe("self");
  expect(found["amount"]).toBe("variable");
  expect(found["double"]).toBe("call");
  expect(found["array"]).toBe("macro");
  expect(found["append"]).toBe("method");
  expect(found["xs"]).toBe("variable");
  expect(found["@"]).toBe("operator");
});

test("a struct's name is highlighted as a definition", () => {
  expect(classes("struct Player { health: u32 }")["Player"]).toBe("defType");
  expect(classes("enum Shape { Circle: u32 }")["Circle"]).toBe("defProperty");
});

test("a new line inside a block is indented", () => {
  const indentAt = (doc: string) => getIndentation(stateFor(doc), doc.length);
  expect(indentAt("fn f() {\n")).toBe(4);
  expect(indentAt("fn f() {\n    loop {\n")).toBe(8);
  expect(indentAt("struct P {\n")).toBe(4);
  expect(indentAt("fn f() {\n    match x {\n")).toBe(8);
});

test("blocks fold", () => {
  const doc = "fn f() {\n    let x = 1;\n    x\n}\n";
  const state = stateFor(doc);
  const range = foldable(state, 0, state.doc.line(1).to);
  expect(range).not.toBeNull();
  expect(state.sliceDoc(range!.from - 1, range!.from)).toBe("{");
  expect(state.sliceDoc(range!.to, range!.to + 1)).toBe("}");
});
