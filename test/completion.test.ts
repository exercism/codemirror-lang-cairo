// These tests put the cursor at the `‸` in each snippet of code and ask every
// completion source the language provides what it would offer there.

import { expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { CompletionContext } from "@codemirror/autocomplete";
import type { CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { cairo } from "../dist/index.js";

async function labelsAt(code: string, explicit = false) {
  const pos = code.indexOf("‸");
  const doc = code.slice(0, pos) + code.slice(pos + 1);
  // A new state parses for a short time and then stops, which on a busy machine
  // leaves the tree unfinished. This finishes the parse, and the empty
  // transaction hands the finished tree to the state.
  const created = EditorState.create({ doc, extensions: [cairo()] });
  ensureSyntaxTree(created, doc.length, 5000);
  const state = created.update({}).state;
  const context = new CompletionContext(state, pos, explicit);
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos);
  const labels: string[] = [];
  for (const source of sources) {
    const result = (await source(context)) as CompletionResult | null;
    if (result) for (const option of result.options) labels.push(option.label);
  }
  return labels;
}

async function offers(code: string, ...names: string[]) {
  const labels = await labelsAt(code);
  for (const name of names) expect(labels).toContain(name);
}

async function withholds(code: string, ...names: string[]) {
  const labels = await labelsAt(code);
  for (const name of names) expect(labels).not.toContain(name);
}

test("keywords, snippets and macros are offered", async () => {
  await offers("fn f() { lo‸ }", "loop");
  await offers("fn f() { ma‸ }", "match");
  await offers("im‸", "impl");
  await offers("fn f() { let x = arr‸ }", "array!");
  await offers("fn f() { assert_e‸ }", "assert_eq!");
  await offers("fn f() { prin‸ }", "println!");
});

test("core types and traits are offered", async () => {
  await offers("fn f(x: fe‸)", "felt252");
  await offers("fn f(x: u2‸)", "u256");
  await offers("fn f(x: Byte‸)", "ByteArray");
  await offers("fn f() { let a = ArrayT‸ }", "ArrayTrait");
  await offers("#[derive(Dr‸)]", "Drop");
  await offers("fn f() -> Opt‸", "Option");
});

test("functions are offered after a core trait", async () => {
  await offers("fn f() { let a = ArrayTrait::‸ }", "new", "append", "span", "len", "pop_front");
  await offers("fn f() { let a = ArrayTrait::<u32>::‸ }", "new");
  await offers("fn f() { SpanTrait::‸ }", "slice", "pop_back");
  await offers("fn f() { let x = Option::‸ }", "Some", "None");
  await offers("fn f() { let x = OptionTrait::‸ }", "unwrap", "is_some");
  await offers("fn f() { let x = Result::‸ }", "Ok", "Err");
  await withholds("fn f() { let a = ArrayTrait::‸ }", "loop", "felt252");
});

test("core paths are offered", async () => {
  await offers("use core::‸", "array", "dict", "fmt", "num");
  await offers("use core::dict::‸", "Felt252Dict", "Felt252DictTrait");
  await offers("use core::num::traits::‸", "Zero", "Pow", "Sqrt");
  await offers("use core::fmt::{Display, ‸", "Formatter", "Error");
  await offers("fn f() { core::cmp::‸ }", "min", "max");
  await offers("use core::ar‸", "array");
  await offers("use core::array::Arr‸", "ArrayTrait");
});

test("common methods are offered after a dot", async () => {
  await offers("fn f(xs: @Array<u32>) { xs.‸ }", "len", "span", "at", "append", "is_empty");
  await offers("fn f(x: u8) { x.‸ }", "into", "try_into", "unwrap");
  await withholds("fn f(xs: @Array<u32>) { xs.‸ }", "loop", "felt252");
});

test("names declared in the file are offered", async () => {
  await offers("fn double(x: u32) -> u32 { x * 2 }\nfn g() { dou‸ }", "double");
  await offers("const LIMIT: u32 = 10;\nfn g() { LI‸ }", "LIMIT");
  await offers("struct Point { x: u32 }\nfn g(p: Po‸)", "Point");
  await offers("use core::dict::Felt252Dict;\nfn g() { let d: Felt‸ }", "Felt252Dict");
});

test("parameters and local variables are offered in scope only", async () => {
  await offers("fn area(width: u32, height: u32) -> u32 { wid‸ }", "width", "height");
  await withholds("fn area(width: u32) -> u32 { width }\nfn other() { wid‸ }", "width");
  await offers("fn f() {\n  let mut total = 0;\n  tot‸\n}", "total");
  await withholds("fn f() {\n  tot‸\n  let total = 0;\n}", "total");
  await offers("fn f() { for item in xs { ite‸ } }", "item");
  await withholds("fn f() { for item in xs { } ite‸ }", "item");
  await offers("fn f() { match x { Option::Some(inner) => inn‸, Option::None => 0 } }", "inner");
  await withholds("fn f() { match x { Option::Some(inner) => 0, Option::None => inn‸ } }", "inner");
  await offers("fn f() { while let Option::Some(head) = s.pop_front() { hea‸ } }", "head");
  await offers("fn f<Elem, +Drop<Elem>>(x: El‸) {}", "Elem");
});

test("names are offered inside macro arguments", async () => {
  await offers("fn double(x: u32) -> u32 { x * 2 }\nfn g() { assert_eq!(dou‸ }", "double");
  await offers("fn g(limit: u32) { let xs = array![lim‸] }", "limit");
});

test("self is offered in methods", async () => {
  await offers("impl PImpl of PTrait {\n  fn f(ref self: Player) { sel‸ }\n}", "self");
});

test("fields, methods and variants declared in the file are offered", async () => {
  const code =
    "#[derive(Drop)]\nstruct Player { health: u32, mana: Option<u32> }\n" +
    "#[generate_trait]\nimpl PlayerImpl of PlayerTrait {\n" +
    "  fn new() -> Player { Player { health: 1, mana: Option::None } }\n" +
    "  fn heal(ref self: Player) { self.health += 1; }\n}\n";
  await offers(code + "fn f(p: Player) { p.‸ }", "health", "mana", "heal");
  await offers(code + "fn f() { PlayerTrait::‸ }", "new", "heal");
  await offers(code + "fn f() { PlayerImpl::‸ }", "new");
  await offers("enum Color { Red, Green }\nfn f() { Color::‸ }", "Red", "Green");
  await offers("trait Shape { fn area(self: @u32) -> u32; }\nimpl SImpl of Shape { fn area(self: @u32) -> u32 { Self::‸ } }", "area");
});

test("super:: offers the parent module's items", async () => {
  await offers("fn response() {}\nmod tests {\n  use super::‸\n}", "response");
});

test("nothing is offered inside strings, short strings and comments", async () => {
  await withholds('fn f() { let limit = 1; let s = "li‸"; }', "limit", "loop");
  await withholds("fn f() { let limit = 1; let s = 'li‸'; }", "limit", "loop");
  await withholds("fn f() { let limit = 1; // li‸\n}", "limit", "loop");
});

test("nothing is offered where a new name is declared", async () => {
  await withholds("fn f() { let lo‸ }", "loop");
  await withholds("struct Po‸", "Point", "Option");
  await withholds("fn do‸", "double");
});
