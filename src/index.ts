import { parser } from "./syntax.grammar";
import {
  LRLanguage,
  LanguageSupport,
  continuedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp,
} from "@codemirror/language";
import { styleTags, tags as t } from "@lezer/highlight";
import { localCompletionSource, keywordCompletionSource } from "./complete";

export const cairoLanguage = LRLanguage.define({
  name: "cairo",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        IfExpression: continuedIndent({ except: /^\s*({|else\b)/ }),
        "String BlockComment": () => null,
        AttributeItem: (cx) => cx.continue(),
        "Statement MatchArm": continuedIndent(),
      }),
      foldNodeProp.add((type) => {
        if (/(Block|edTokens|List)$/.test(type.name)) return foldInside;
        if (type.name == "BlockComment") return (tree) => ({ from: tree.from + 2, to: tree.to - 2 });
        return undefined;
      }),
      styleTags({
        "const struct enum type fn impl trait let of": t.definitionKeyword,
        "mod use crate": t.moduleKeyword,
        "pub mut extern nopanic implicits": t.modifier,
        "for if else loop while match continue break return": t.controlKeyword,
        "as in ref": t.operatorKeyword,
        "_ super": t.keyword,
        self: t.self,
        String: t.string,
        ShortString: t.special(t.string),
        Escape: t.escape,
        Boolean: t.bool,
        Identifier: t.variableName,
        "CallExpression/Identifier CallExpression/ScopedIdentifier/Identifier": t.function(t.variableName),
        "GenericFunction/Identifier GenericFunction/ScopedIdentifier/Identifier": t.function(t.variableName),
        BoundIdentifier: t.definition(t.variableName),
        "FunctionItem/BoundIdentifier": t.function(t.definition(t.variableName)),
        "StructItem/TypeIdentifier EnumItem/TypeIdentifier TraitItem/TypeIdentifier ImplItem/TypeIdentifier TypeItem/TypeIdentifier":
          t.definition(t.typeName),
        "EnumVariant/Identifier": t.definition(t.propertyName),
        FieldIdentifier: t.propertyName,
        "FieldDeclaration/FieldIdentifier": t.definition(t.propertyName),
        "CallExpression/FieldExpression/FieldIdentifier": t.function(t.propertyName),
        ScopeIdentifier: t.namespace,
        TypeIdentifier: t.typeName,
        "MacroInvocation/Identifier MacroInvocation/ScopedIdentifier/Identifier": t.macroName,
        '"!"': t.macroName,
        UpdateOp: t.updateOperator,
        LineComment: t.lineComment,
        BlockComment: t.blockComment,
        Integer: t.integer,
        ArithOp: t.arithmeticOperator,
        LogicOp: t.logicOperator,
        BitOp: t.bitwiseOperator,
        CompareOp: t.compareOperator,
        "=": t.definitionOperator,
        ".. ..= => ->": t.punctuation,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ }": t.brace,
        ". DerefOp": t.derefOperator,
        '"@"': t.operator,
        ", ; ::": t.separator,
        "Attribute/...": t.meta,
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: "//", block: { open: "/*", close: "*/" } },
    indentOnInput: /^\s*(?:\{|\})$/,
    closeBrackets: { brackets: ["(", "[", "{", '"', "'"] },
  },
});

/// Cairo language support, with completion for keywords, the core
/// library, snippets and the names declared in the file.
export function cairo() {
  return new LanguageSupport(cairoLanguage, [
    cairoLanguage.data.of({ autocomplete: keywordCompletionSource }),
    cairoLanguage.data.of({ autocomplete: localCompletionSource }),
  ]);
}

export { parser };
export { snippets } from "./snippets";
export { localCompletionSource, keywordCompletionSource } from "./complete";
