// Adapted from the completion in Exercism's fork of @codemirror/lang-rust
// (MIT), which follows @codemirror/lang-go's `localCompletionSource`.

import { NodeWeakMap, SyntaxNode } from "@lezer/common";
import { syntaxTree } from "@codemirror/language";
import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  snippetCompletion as snip,
} from "@codemirror/autocomplete";
import { Text } from "@codemirror/state";
import { snippets } from "./snippets";
import { coreModules, coreTraits } from "./corelib";
import { completeWords } from "./complete-words";

const kw =
  (type: string, detail?: string) =>
  (label: string): Completion =>
    detail ? { label, type, detail } : { label, type };

const keywordNames =
  "as break const continue crate else enum extern false fn for if impl implicits in let loop " +
  "match mod mut nopanic of pub ref return self Self struct super trait true type use while";

// The names in Cairo's prelude (edition 2024_07), which every file can use
// without a `use`.
const preludeTypes =
  "felt252 bool usize u8 u16 u32 u64 u128 u256 i8 i16 i32 i64 i128 bytes31 " +
  "ByteArray Array Span Option Result Box Nullable NonZero Felt252Dict Panic PanicResult";

const preludeTraits =
  "ArrayTrait SpanTrait ToSpanTrait BoxTrait ByteArrayTrait Bytes31Trait Clone Felt252DictTrait " +
  "FromIterator IntoIterator Iterator NullableTrait Deref OptionTrait ResultTrait Serde " +
  "Add Copy Default Destruct Div DivRem Drop Felt252DictValue Into Mul Neg Not PanicDestruct " +
  "PartialEq PartialOrd Rem Sub TryInto";

/// Cairo's keywords, and the types, traits and functions that every file can
/// use without importing them.
export const builtins: readonly Completion[] = [
  ...keywordNames.split(" ").map(kw("keyword")),
  ...preludeTypes.split(" ").map(kw("type", "core")),
  ...preludeTraits.split(" ").map(kw("interface", "core")),
  ...["Some", "None", "Ok", "Err"].map(kw("enum", "core")),
  ...["assert", "panic", "panic_with_felt252"].map(kw("function", "core")),
  ...["core", "starknet"].map(kw("namespace")),
];

const macro = (template: string, label: string) =>
  snip(template, { label, type: "function", detail: "macro" });

/// Cairo's built-in macros.
export const macros: readonly Completion[] = [
  macro("array![${}]", "array!"),
  macro('println!("${}")', "println!"),
  macro('print!("${}")', "print!"),
  macro('format!("${}")', "format!"),
  macro('write!(${f}, "${}")', "write!"),
  macro('writeln!(${f}, "${}")', "writeln!"),
  macro('panic!("${}")', "panic!"),
  macro("assert!(${})", "assert!"),
  macro("assert_eq!(${left}, ${right})", "assert_eq!"),
  macro("assert_ne!(${left}, ${right})", "assert_ne!"),
  macro("assert_lt!(${left}, ${right})", "assert_lt!"),
  macro("assert_le!(${left}, ${right})", "assert_le!"),
  macro("assert_gt!(${left}, ${right})", "assert_gt!"),
  macro("assert_ge!(${left}, ${right})", "assert_ge!"),
  macro("consteval_int!(${})", "consteval_int!"),
  macro('selector!("${}")', "selector!"),
];

// Parse a list from `corelib.ts`, where a name can carry a completion type
// after a colon.
function parseNames(list: string, defaultType: string, detail?: string): Completion[] {
  return list.split(" ").map((entry) => {
    const [label, type] = entry.split(":");
    return detail ? { label, type: type || defaultType, detail } : { label, type: type || defaultType };
  });
}

const commonMethodTraits = [
  "ArrayTrait", "SpanTrait", "ToSpanTrait", "OptionTrait", "ResultTrait", "ByteArrayTrait",
  "Felt252DictTrait", "BoxTrait", "NullableTrait", "Iterator", "IntoIterator", "Into", "TryInto",
  "Clone", "PartialEq", "Zero", "One", "Pow", "Sqrt", "DivRem", "Felt252DictEntryTrait",
];

/// Methods from the core library that are common enough to offer after a
/// `.`, whatever the type of the value before it.
export const commonMethods: readonly Completion[] = (() => {
  const seen = new Set<string>();
  const options: Completion[] = [];
  for (const name of commonMethodTraits) {
    for (const entry of (coreTraits[name] || "").split(" ")) {
      const [label, type] = entry.split(":");
      if (!label || type || seen.has(label)) continue;
      seen.add(label);
      options.push({ label, type: "method", detail: name });
    }
  }
  return options;
})();

// The variants of the core enums that `Type::` offers.
const coreEnums: { [name: string]: string } = {
  Option: "Some None",
  Result: "Ok Err",
};

// Completions after `Name::`, where the name is a trait or enum from the core
// library.
function corePathMembers(name: string): Completion[] | null {
  const options: Completion[] = [];
  if (coreEnums[name]) options.push(...parseNames(coreEnums[name], "enum"));
  if (coreTraits[name]) {
    for (const entry of coreTraits[name].split(" ")) {
      const [label] = entry.split(":");
      options.push({ label, type: "function", detail: name });
    }
  }
  return options.length ? options : null;
}

// Completions after a module path such as `core::array::`.
function coreModuleMembers(path: string): Completion[] | null {
  if (path.startsWith("starknet::") || path == "starknet") path = "core::" + path;
  const list = coreModules[path];
  return list ? parseNames(list, "function") : null;
}

// A declared name, offered while the cursor is between `from` and `to`.
type Def = { label: string; type: string; from: number; to: number };

// Names declared in a file that are reached through a value or a path:
// fields and methods after `.`, and variants and functions after `Name::`.
type Members = { fields: Completion[]; methods: Completion[]; paths: { [name: string]: Completion[] } };

const ScopeNodes = new Set([
  "SourceFile", "Block", "DeclarationList",
  "FunctionItem", "ClosureExpression", "ImplItem", "TraitItem", "StructItem", "EnumItem",
  "ForExpression", "MatchArm", "IfExpression", "WhileExpression",
]);

const ItemTypes: { [name: string]: [string, string] } = {
  FunctionItem: ["BoundIdentifier", "function"],
  StructItem: ["TypeIdentifier", "class"],
  EnumItem: ["TypeIdentifier", "enum"],
  TraitItem: ["TypeIdentifier", "interface"],
  ImplItem: ["TypeIdentifier", "class"],
  TypeItem: ["TypeIdentifier", "type"],
  ExternTypeItem: ["TypeIdentifier", "type"],
  ConstItem: ["BoundIdentifier", "constant"],
  ModItem: ["BoundIdentifier", "namespace"],
};

function name(doc: Text, node: SyntaxNode | null) {
  return node ? doc.sliceString(node.from, node.to) : "";
}

const isValueName = (name: string) => /^[a-z_]/.test(name);

// Collect the names bound by a pattern. Names that start with a capital
// letter refer to existing constants or variants, so they are skipped.
function patternNames(doc: Text, pattern: SyntaxNode, add: (name: string) => void) {
  if (pattern.name == "BoundIdentifier") {
    const label = name(doc, pattern);
    if (isValueName(label)) add(label);
  } else if (pattern.name != "ScopedIdentifier") {
    for (let ch = pattern.firstChild; ch; ch = ch.nextSibling) patternNames(doc, ch, add);
  }
}

function isPattern(node: SyntaxNode) {
  return node.type.is("Pattern");
}

function firstPattern(node: SyntaxNode) {
  for (let ch = node.firstChild; ch; ch = ch.nextSibling) if (isPattern(ch)) return ch;
  return null;
}

// Whether a parameter is `self`, `ref self` or `mut self`.
function isSelfParam(param: SyntaxNode) {
  let pattern = firstPattern(param);
  while (pattern && (pattern.name == "RefPattern" || pattern.name == "MutPattern")) pattern = firstPattern(pattern);
  return pattern?.name == "SelfPattern";
}

function typeParams(doc: Text, node: SyntaxNode, defs: Def[]) {
  const list = node.getChild("TypeParamList");
  if (!list) return;
  for (let ch = list.firstChild; ch; ch = ch.nextSibling) {
    let id: SyntaxNode | null = null, type = "type";
    if (ch.name == "TypeIdentifier") id = ch;
    else if (ch.name == "ConstrainedTypeParameter") id = ch.getChild("TypeIdentifier");
    else if (ch.name == "NamedImplParameter") (id = ch.getChild("TypeIdentifier")), (type = "class");
    else if (ch.name == "ConstParameter") (id = ch.getChild("BoundIdentifier")), (type = "constant");
    if (id) defs.push({ label: name(doc, id), type, from: node.from, to: node.to });
  }
}

function paramNames(doc: Text, list: SyntaxNode | null, scope: SyntaxNode, defs: Def[]) {
  if (!list) return;
  for (const param of list.getChildren("Parameter")) {
    const pattern = firstPattern(param);
    if (isSelfParam(param)) defs.push({ label: "self", type: "variable", from: scope.from, to: scope.to });
    else if (pattern)
      patternNames(doc, pattern, (label) => defs.push({ label, type: "variable", from: scope.from, to: scope.to }));
  }
}

// Names bound by `if let` and `while let`, which are visible in the first
// block only.
function letCondNames(doc: Text, node: SyntaxNode, defs: Def[]) {
  const block = node.getChild("Block");
  if (!block) return;
  for (const decl of node.getChildren("LetDeclaration")) {
    const pattern = firstPattern(decl);
    if (pattern)
      patternNames(doc, pattern, (label) => defs.push({ label, type: "variable", from: block.from, to: block.to }));
  }
}

function itemNames(doc: Text, scope: SyntaxNode, defs: Def[]) {
  for (let ch = scope.firstChild; ch; ch = ch.nextSibling) {
    const decl = ch.name == "AttributeItem" ? ch.lastChild : ch;
    if (!decl) continue;
    const item = ItemTypes[decl.name];
    if (item) {
      const id = decl.getChild(item[0]);
      if (id) defs.push({ label: name(doc, id), type: item[1], from: scope.from, to: scope.to });
    } else if (decl.name == "UseDeclaration") {
      const cur = decl.cursor();
      while (cur.next() && cur.from < decl.to)
        if (cur.name == "BoundIdentifier") {
          const label = doc.sliceString(cur.from, cur.to);
          defs.push({ label, type: isValueName(label) ? "namespace" : "type", from: scope.from, to: scope.to });
        }
    } else if (decl.name == "LetDeclaration") {
      const pattern = firstPattern(decl);
      if (pattern)
        patternNames(doc, pattern, (label) => defs.push({ label, type: "variable", from: decl.to, to: scope.to }));
    }
  }
}

const scopeCache = new NodeWeakMap<readonly Def[]>();

function getScope(doc: Text, node: SyntaxNode): readonly Def[] {
  const cached = scopeCache.get(node);
  if (cached) return cached;
  const defs: Def[] = [];
  switch (node.name) {
    case "SourceFile":
    case "Block":
      itemNames(doc, node, defs);
      break;
    case "DeclarationList":
      // The functions in an impl or trait body are reached through a path or
      // `.`, so only a module body adds names to the scope.
      if (node.parent?.name == "ModItem") itemNames(doc, node, defs);
      break;
    case "FunctionItem":
      typeParams(doc, node, defs);
      paramNames(doc, node.getChild("ParamList"), node, defs);
      break;
    case "ClosureExpression":
      paramNames(doc, node.getChild("ParamList"), node, defs);
      break;
    case "ImplItem":
    case "TraitItem":
    case "StructItem":
    case "EnumItem":
      typeParams(doc, node, defs);
      break;
    case "ForExpression": {
      const block = node.getChild("Block");
      const pattern = firstPattern(node);
      if (block && pattern)
        patternNames(doc, pattern, (label) => defs.push({ label, type: "variable", from: block.from, to: block.to }));
      break;
    }
    case "MatchArm": {
      const pattern = firstPattern(node);
      if (pattern)
        patternNames(doc, pattern, (label) => defs.push({ label, type: "variable", from: node.from, to: node.to }));
      break;
    }
    case "IfExpression":
    case "WhileExpression":
      letCondNames(doc, node, defs);
      break;
  }
  scopeCache.set(node, defs);
  return defs;
}

// The last name in a type, such as `PlayerTrait` in `PlayerTrait` and
// `Into` in `Into<u32, Roman>`.
function typeName(doc: Text, type: SyntaxNode | null): string {
  if (!type) return "";
  if (type.name == "TypeIdentifier") return name(doc, type);
  if (type.name == "GenericType") return typeName(doc, type.firstChild);
  if (type.name == "ScopedTypeIdentifier") return typeName(doc, type.lastChild);
  return "";
}

// The names an impl's functions are reached through: the impl's own name
// and the name of the trait it implements.
function implOwners(doc: Text, impl: SyntaxNode): string[] {
  const owners = [name(doc, impl.getChild("TypeIdentifier"))];
  const trait = impl.getChild("ImplementedTrait");
  if (trait) owners.push(typeName(doc, trait.firstChild));
  return owners.filter((o) => o);
}

const memberCache = new NodeWeakMap<Members>();

function getMembers(doc: Text, top: SyntaxNode): Members {
  const cached = memberCache.get(top);
  if (cached) return cached;
  const fields: Completion[] = [], methods: Completion[] = [];
  const paths: { [name: string]: Completion[] } = Object.create(null);
  const addPath = (owner: string, option: Completion) => (paths[owner] || (paths[owner] = [])).push(option);
  const cur = top.cursor();
  while (cur.next()) {
    if (cur.name == "FieldDeclaration") {
      const id = cur.node.getChild("FieldIdentifier");
      if (id) fields.push({ label: name(doc, id), type: "property" });
    } else if (cur.name == "EnumItem") {
      const enumName = name(doc, cur.node.getChild("TypeIdentifier"));
      const list = cur.node.getChild("EnumVariantList");
      if (list)
        for (const v of list.getChildren("EnumVariant"))
          addPath(enumName, { label: name(doc, v.getChild("Identifier")), type: "enum" });
    } else if (cur.name == "ImplItem" || cur.name == "TraitItem") {
      const owners =
        cur.name == "ImplItem" ? implOwners(doc, cur.node) : [name(doc, cur.node.getChild("TypeIdentifier"))];
      const body = cur.node.getChild("DeclarationList");
      if (body)
        for (let ch = body.firstChild; ch; ch = ch.nextSibling) {
          const decl = ch.name == "AttributeItem" ? ch.lastChild : ch;
          if (decl?.name == "FunctionItem") {
            const label = name(doc, decl.getChild("BoundIdentifier"));
            const first = decl.getChild("ParamList")?.getChild("Parameter");
            const isMethod = !!first && isSelfParam(first);
            if (isMethod) methods.push({ label, type: "method" });
            for (const owner of owners) addPath(owner, { label, type: isMethod ? "method" : "function" });
          } else if (decl?.name == "ConstItem") {
            for (const owner of owners)
              addPath(owner, { label: name(doc, decl.getChild("BoundIdentifier")), type: "constant" });
          }
        }
    }
  }
  const result = { fields, methods, paths };
  memberCache.set(top, result);
  return result;
}

function dedupe(options: Completion[]) {
  const seen = new Set<string>();
  return options.filter((o) => !seen.has(o.label) && !!seen.add(o.label));
}

// Nodes where completion would only get in the way: inside literals and
// comments, and where the user is typing a new name.
const dontComplete = [
  "String", "ShortString", "LineComment", "BlockComment", "Integer", "BoundIdentifier", "FieldIdentifier",
];

const DefinitionParents = new Set([
  "StructItem", "EnumItem", "TraitItem", "ImplItem", "TypeItem", "AssociatedType", "ExternTypeItem",
  "TypeParamList", "ConstrainedTypeParameter", "NamedImplParameter", "EnumVariant",
]);

const PatternParents = new Set(["MatchArm", "TuplePattern", "OrPattern", "SlicePattern"]);

function inDontComplete(doc: Text, node: SyntaxNode) {
  if (dontComplete.indexOf(node.name) > -1) {
    // A field after `.` is a FieldIdentifier too, and is completed with members.
    if (node.name == "FieldIdentifier" && node.parent?.name == "FieldExpression") return false;
    // A capitalised name in a pattern, such as `None` in a match arm, refers
    // to an existing constant or variant.
    if (node.name == "BoundIdentifier" && !isValueName(name(doc, node)) && node.parent &&
        PatternParents.has(node.parent.name)) return false;
    // The last name in a `use` path refers to an existing item.
    if (node.name == "BoundIdentifier") {
      for (let p = node.parent; p; p = p.parent) {
        if (p.name == "UseAsClause") return false;
        if (p.name == "UseDeclaration") return !!node.parent && node.parent.name == "UseAsClause";
      }
    }
    return true;
  }
  if ((node.name == "TypeIdentifier" || node.name == "Identifier") && node.parent &&
      DefinitionParents.has(node.parent.name) && isDefinitionName(node))
    return true;
  for (let p: SyntaxNode | null = node; p; p = p.parent)
    if (p.name == "LineComment" || p.name == "BlockComment" || p.name == "String" || p.name == "ShortString")
      return true;
  return false;
}

// The name being declared by a struct, enum, trait, impl, type or generic
// parameter, as opposed to a type used inside it.
function isDefinitionName(node: SyntaxNode) {
  const parent = node.parent!;
  if (parent.name == "TypeParamList") return true;
  if (parent.name == "EnumVariant") return node.name == "Identifier";
  return parent.getChild("TypeIdentifier")?.from == node.from;
}

const Identifier = /^[\w\xa1-￿]*$/;

// Describe what comes before the word being typed: a `.` (member access), a
// `name::` path, or nothing. Generic arguments, as in `ArrayTrait::<u32>::`,
// are left out of the path. In a use list such as `use core::fmt::{Display, `,
// the path is the one before the brace.
function prefixOf(context: CompletionContext, wordFrom: number) {
  const before = context.state
    .sliceDoc(Math.max(0, wordFrom - 200), wordFrom)
    .replace(/(::)?\s*<[^<>;{}()]*>(?=\s*::)/g, "");
  if (/(^|[^.])\.\s*$/.test(before)) return { kind: "member" as const, path: "" };
  const path = /((?:\w+\s*::\s*)+)(\{[\w\s,]*)?$/.exec(before);
  if (path && (!path[2] || /[{,]\s*$/.test(path[2]))) {
    const segments = path[1].split("::").map((s) => s.trim()).filter((s) => s);
    return { kind: "path" as const, path: segments.join("::") };
  }
  if (/::\s*$/.test(before)) return { kind: "path" as const, path: "" };
  return null;
}

/// Completion source that looks up names declared in Cairo code. It offers
/// names in scope at the cursor, fields and methods after `.`, and variants
/// and functions after `Name::`. After a core library path such as
/// `core::array::` or a trait such as `ArrayTrait::`, it offers that path's
/// items.
export const localCompletionSource: CompletionSource = (context): CompletionResult | null => {
  const tree = syntaxTree(context.state);
  const inner = tree.resolveInner(context.pos, -1);
  if (inDontComplete(context.state.doc, inner)) return null;
  const word = context.matchBefore(/[\w\xa1-￿]+/);
  const from = word ? word.from : context.pos;
  const prefix = prefixOf(context, from);
  if (!word && !prefix && !context.explicit) return null;
  const doc = context.state.doc;

  if (prefix?.kind == "member") {
    const { fields, methods } = getMembers(doc, tree.topNode);
    return { from, options: dedupe(fields.concat(methods, commonMethods)), validFor: Identifier };
  }
  if (prefix?.kind == "path") {
    const path = prefix.path;
    if (path == "core" || path.startsWith("core::") || path == "starknet" || path.startsWith("starknet::")) {
      const options = coreModuleMembers(path);
      return options ? { from, options, validFor: Identifier } : null;
    }
    const last = path.split("::").pop() || "";
    if (last == "super" || last == "crate") {
      const defs: Def[] = [];
      itemNames(doc, tree.topNode, defs);
      return { from, options: dedupe(defs.map((d) => ({ label: d.label, type: d.type }))), validFor: Identifier };
    }
    let owners = [last];
    if (last == "Self") {
      for (let p: SyntaxNode | null = inner; p; p = p.parent)
        if (p.name == "ImplItem") { owners = implOwners(doc, p); break; }
        else if (p.name == "TraitItem") { owners = [name(doc, p.getChild("TypeIdentifier"))]; break; }
    }
    const members = getMembers(doc, tree.topNode).paths;
    const options: Completion[] = [];
    for (const owner of owners) {
      if (members[owner]) options.push(...members[owner]);
      const core = corePathMembers(owner);
      if (core) options.push(...core);
    }
    return options.length ? { from, options: dedupe(options), validFor: Identifier } : null;
  }

  const options: Completion[] = [];
  for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent) {
    if (!ScopeNodes.has(pos.name)) continue;
    for (const def of getScope(doc, pos))
      if (def.from <= context.pos && def.to >= context.pos) options.push({ label: def.label, type: def.type });
  }
  return { from, options: dedupe(options), validFor: Identifier };
};

const fromList = completeWords((snippets as Completion[]).concat(builtins, macros));

/// Completion source for Cairo's keywords, prelude names, built-in macros and
/// snippets. It stays quiet inside strings and comments, after `.` and in
/// `::` paths.
export const keywordCompletionSource: CompletionSource = (context) => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (inDontComplete(context.state.doc, inner)) return null;
  const word = context.matchBefore(/[\w\xa1-￿!]+/);
  if (prefixOf(context, word ? word.from : context.pos)) return null;
  return fromList(context);
};
