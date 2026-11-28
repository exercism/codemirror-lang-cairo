import { Completion, snippetCompletion as snip } from "@codemirror/autocomplete";

const s = (template: string, label: string, detail: string) =>
  snip(template, { label, detail, type: "keyword" });

/// Snippets for Cairo's common constructs.
export const snippets: readonly Completion[] = [
  s("fn ${name}(${params}) -> ${Type} {\n\t${}\n}", "fn", "definition"),
  s("pub fn ${name}(${params}) -> ${Type} {\n\t${}\n}", "pub fn", "public definition"),
  s("fn ${name}(self: @${Type}${params}) -> ${Type} {\n\t${}\n}", "fn", "method"),
  s("fn ${name}(ref self: ${Type}${params}) {\n\t${}\n}", "fn", "method that changes self"),
  s("#[derive(${Copy}, ${Drop})]\nstruct ${Name} {\n\t${field}: ${Type},\n}", "struct", "definition"),
  s("#[derive(${Copy}, ${Drop}, ${PartialEq})]\nenum ${Name} {\n\t${Variant},\n}", "enum", "definition"),
  s("trait ${Name} {\n\t${}\n}", "trait", "definition"),
  s("impl ${Name} of ${Trait} {\n\t${}\n}", "impl", "trait implementation"),
  s("#[generate_trait]\nimpl ${Name}Impl of ${Name}Trait {\n\t${}\n}", "impl", "with a generated trait"),
  s("let ${name} = ${value};", "let", "binding"),
  s("let mut ${name} = ${value};", "let mut", "mutable binding"),
  s("if ${condition} {\n\t${}\n}", "if", "block"),
  s("if ${condition} {\n\t${}\n} else {\n\t${}\n}", "if", "/ else block"),
  s("if let ${pattern} = ${value} {\n\t${}\n}", "if let", "block"),
  s("match ${value} {\n\t${pattern} => ${},\n\t_ => ${},\n}", "match", "expression"),
  s("loop {\n\t${}\n}", "loop", "infinite loop"),
  s("while ${condition} {\n\t${}\n}", "while", "loop"),
  s("while let ${pattern} = ${value} {\n\t${}\n}", "while let", "loop"),
  s("for ${item} in ${iterable} {\n\t${}\n}", "for", "loop"),
  s("use ${core}::${name};", "use", "import"),
  s("mod ${name} {\n\t${}\n}", "mod", "module"),
  s("#[test]\nfn ${name}() {\n\t${}\n}", "test", "function"),
];
