import type { ReactNode } from "react";

const KEYWORDS = new Set([
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del",
  "elif", "else", "except", "False", "finally", "for", "from", "global", "if", "import",
  "in", "is", "lambda", "None", "nonlocal", "not", "or", "pass", "raise", "return",
  "True", "try", "while", "with", "yield",
]);

const BUILTINS = new Set([
  "abs", "all", "any", "bool", "dict", "enumerate", "float", "int", "isinstance", "len",
  "list", "max", "min", "open", "print", "range", "round", "set", "sorted", "str", "sum",
  "tuple", "zip",
]);

const TOKEN_RE = /(#[^\n]*)|((?:[frbuFRBU]{0,2})(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'))|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/g;

export function PythonCode({ code }: { code: string }) {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  TOKEN_RE.lastIndex = 0;
  for (const m of code.matchAll(TOKEN_RE)) {
    const start = m.index ?? 0;
    if (start > last) nodes.push(code.slice(last, start));
    const text = m[0];
    if (m[1]) nodes.push(<span key={key++} className="py-comment">{text}</span>);
    else if (m[2]) nodes.push(<span key={key++} className="py-string">{text}</span>);
    else if (m[3]) nodes.push(<span key={key++} className="py-number">{text}</span>);
    else if (m[4]) {
      if (KEYWORDS.has(m[4])) nodes.push(<span key={key++} className="py-kw">{text}</span>);
      else if (BUILTINS.has(m[4])) nodes.push(<span key={key++} className="py-builtin">{text}</span>);
      else nodes.push(text);
    }
    last = start + text.length;
  }
  if (last < code.length) nodes.push(code.slice(last));
  return (
    <pre className="py-code">
      <code>{nodes}</code>
    </pre>
  );
}
