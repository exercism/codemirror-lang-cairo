// These tokenizers come from @lezer/rust (MIT, by Marijn Haverbeke).

import { ExternalTokenizer } from "@lezer/lr";
import { closureParamDelim, tpOpen, tpClose } from "./syntax.grammar.terms";

const Pipe = 124, LessThan = 60, GreaterThan = 62, Equal = 61;

// A `|` read where the grammar allows a closure's parameter list opens one.
export const closureParam = new ExternalTokenizer((input) => {
  if (input.next == Pipe) input.acceptToken(closureParamDelim, 1);
});

// The `<` and `>` around generic arguments are read one character at a time,
// so that the `>>` in `Array<Array<u32>>` closes two lists.
export const tpDelim = new ExternalTokenizer((input) => {
  if (input.next == LessThan && input.peek(1) != Equal) input.acceptToken(tpOpen, 1);
  else if (input.next == GreaterThan) input.acceptToken(tpClose, 1);
});
