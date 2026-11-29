# Cairo language support for CodeMirror

![NPM Version](https://img.shields.io/npm/v/@exercism/codemirror-lang-cairo)

This package gives CodeMirror 6 a Lezer grammar for Cairo, the language of Starknet, with highlighting, indentation, folding and autocomplete.
Exercism's in-browser editor uses it for the Cairo track.

To keep the package working on the Exercism website, don't change the versions of these packages:

```json
"@codemirror/language": "^6.10.1",
"@lezer/highlight": "^1.2.0",
"@lezer/lr": "^1.4.0"
```

## Install

- NPM: `npm install @exercism/codemirror-lang-cairo`
- Yarn: `yarn add @exercism/codemirror-lang-cairo`
- Bun: `bun add @exercism/codemirror-lang-cairo`

## Usage

```js
import { EditorView, basicSetup } from "codemirror";
import { indentUnit } from "@codemirror/language";
import { cairo } from "@exercism/codemirror-lang-cairo";

new EditorView({
  extensions: [basicSetup, cairo(), indentUnit.of("    ")],
  parent: document.body,
});
```

Cairo code is indented with 4 spaces, which is what `scarb fmt` writes, so the example sets a 4-space indent unit.

## What the grammar reads

The grammar reads Cairo 2 as the current compiler accepts it.
That covers functions, structs, enums, traits, `impl Name of Trait`, impl aliases, modules, `use`, constants and type aliases.
It also reads generic parameters such as `+Drop<T>`, `-Copy<T>`, `impl Name: Trait<T>` and `+Iterator<I>[Item: T]`, the `@` snapshot and `*` desnap operators, `ref` parameters and arguments, named arguments such as `f(name: x)` and `f(:name)`, closures, `let ... else`, `if let` and `while let` with let chains, and short strings such as `'hello'` and `'a'_u8`.

Cairo's built-in macros, such as `array![]`, `println!` and `assert_eq!`, take expressions, so the grammar reads their arguments as expressions.
A user-defined macro that takes other tokens, such as `count!(a b c)`, will show an error.
The grammar reads `macro` declarations as a block of tokens.

## Completion

The completion offers:

- the keywords, and snippets for functions, methods, structs, enums, traits, impls, `#[generate_trait]` impls, `let`, `if`, `match`, the loops, `use`, `mod` and tests.
- the built-in macros, such as `array!`, `println!`, `assert!` and `assert_eq!`.
- the types, traits and functions in Cairo's prelude, such as `felt252`, `u256`, `ByteArray`, `ArrayTrait`, `Into`, `Some` and `assert`.
- the functions of a core library trait after its name, as in `ArrayTrait::` or `ArrayTrait::<u32>::`, and the variants after `Option::` and `Result::`.
- the items of a core library module after its path, as in `core::dict::` or `use core::fmt::{Display, `.
- common methods from the core library after a `.`, such as `len`, `span`, `append`, `into` and `unwrap`.
- the names declared in the file where they are in scope: functions, constants, structs, enums, traits, impls, modules, imported names, parameters, generic parameters and the variables bound by `let`, `for`, `match`, `if let` and `while let`.
- the fields and methods declared in the file after a `.`, the functions of an impl or trait declared in the file after its name or `Self::`, the variants of an enum after its name, and the file's items after `super::`.

It offers nothing inside strings, short strings and comments, or where a new name is being declared.

`src/corelib.ts` lists the names in the core library.
The file was generated from the `corelib/src` folder of https://github.com/starkware-libs/cairo. It holds names only.

## Credits

The grammar is adapted from [@lezer/rust](https://code.haverbeke.berlin/lezer/rust) by Marijn Haverbeke, which is released under the MIT licence.
The completion is adapted from Exercism's fork of [@codemirror/lang-rust](https://code.haverbeke.berlin/codemirror/lang-rust), also by Marijn Haverbeke and released under the MIT licence.

## Developing

Run `bun install` to install the dependencies.
Then run `bun run dev` to start a [Vite](https://vite.dev/) server (usually at http://localhost:5173/), which shows `index.html` with a sample program in the editor.

The source files are:

```text
src
├── index.ts (the language, highlighting, indentation and folding)
├── syntax.grammar (the Lezer grammar)
├── tokens.ts (the tokenizers for closure parameters and generic brackets)
├── complete.ts (the completion sources)
├── snippets.ts (the snippets)
└── corelib.ts (the core library names)
```

## Testing

Run `bun run test`.
It builds the package and then runs the tests in `test/`.
The grammar tests in `test/cases` use the built parser, because the grammar needs the tokenizers in `src/tokens.ts`.

## Building

Run `bun run prepare` to build the package into `dist/`.
`bun install` runs the same command, so a fresh install also builds the package.

## Publishing

To publish a new version, set `version` in `package.json` and commit it.
Then push a tag made of `v` followed by that version, for example `v1.0.0`.
The tag starts the Publish workflow, which builds and tests the package and publishes it to npm.
If the tag differs from `version`, the workflow stops before it publishes.
