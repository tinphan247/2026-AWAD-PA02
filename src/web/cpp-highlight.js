/**
 * Split C++ into display tokens, including when the code is an unfinished draft.
 * Keep this function self-contained so the editor can reuse it in the browser.
 * @param {string} source
 * @returns {{ kind: string, text: string }[]}
 */
export function tokenizeCpp(source) {
  const pattern =
    // With the multiline flag, $ also matches a line break. Only EOF can
    // terminate an unfinished block comment before its closing delimiter.
    /(?<comment>\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S])))|(?<directive>^[\t ]*#[^\r\n]*)|(?<string>R"([^ ()\\\t\r\n]{0,16})\([\s\S]*?\)\4"|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*')|(?<number>\b(?:0[xX][\da-fA-F]+|0[bB][01]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)[uUlLfF]*\b)|(?<word>\b[A-Za-z_]\w*)/gm;
  const keywords =
    /^(?:alignas|alignof|auto|break|case|catch|class|concept|const|constexpr|continue|decltype|default|delete|do|else|enum|explicit|export|false|for|friend|if|inline|mutable|namespace|new|noexcept|nullptr|operator|private|protected|public|requires|return|sizeof|static|struct|switch|template|this|throw|true|try|typedef|typename|union|using|virtual|volatile|while)$/;
  const types = /^(?:bool|char|double|float|int|long|short|signed|unsigned|void|wchar_t)$/;
  const tokens = [];
  let end = 0;
  for (const match of source.matchAll(pattern)) {
    const groups = match.groups;
    if (!groups) continue;
    const wordKind = keywords.test(match[0]) ? 'keyword' : types.test(match[0]) ? 'type' : '';
    const kind = groups.comment
      ? 'comment'
      : groups.directive
        ? 'directive'
        : groups.string
          ? 'string'
          : groups.number
            ? 'number'
            : wordKind;
    if (!kind) continue;
    if (match.index > end) tokens.push({ kind: '', text: source.slice(end, match.index) });
    tokens.push({ kind, text: match[0] });
    end = match.index + match[0].length;
  }
  if (end < source.length) tokens.push({ kind: '', text: source.slice(end) });
  return tokens;
}

/**
 * @param {string} source
 * @returns {{ kind: string, text: string }[][]}
 */
export function cppTokenLines(source) {
  /** @type {{ kind: string, text: string }[][]} */
  const lines = [[]];
  for (const { kind, text } of tokenizeCpp(source)) {
    text.split('\n').forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines[lines.length - 1]?.push({ kind, text: part });
    });
  }
  return lines;
}
