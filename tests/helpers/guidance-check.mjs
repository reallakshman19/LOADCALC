// Test helper: the code-like words a page shows outside its <details> folds.
// Codes may stay in attributes and under "Details for checking"; the text a
// user reads without opening a fold has none.

const CODE_LIKE = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/gu;

export function textOutsideFolds(html) {
  let rest = String(html);
  // Remove folds innermost first, so nested folds go too.
  const innermost = /<details\b[^>]*>(?:(?!<details\b)[\s\S])*?<\/details>/u;
  while (innermost.test(rest)) rest = rest.replace(innermost, ' ');
  return rest
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');
}

export function codesShownOutsideFolds(html) {
  return [...new Set(textOutsideFolds(html).match(CODE_LIKE) || [])];
}
