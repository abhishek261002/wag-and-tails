/**
 * What every request goes through before a route sees it, so routes can rely on `body` being an object:
 *  - no body, or the JSON word null, counts as an empty form;
 *  - text, numbers and lists are refused (no route takes one);
 *  - the "null" character is refused: the database cannot store it.
 * Returns the message to refuse with, or null when the request is fine.
 */
export function inputProblem(req: { body?: unknown; query?: unknown; params?: unknown }, isForm: boolean): string | null {
  if (!isForm) {
    if (req.body === undefined || req.body === null) req.body = {};
    else if (typeof req.body !== 'object' || Array.isArray(req.body)) return 'The request is not in the right format';
  }
  if (hasNullCharacter(req.query) || hasNullCharacter(req.params) || (!isForm && hasNullCharacter(req.body))) {
    return 'The text contains a character that cannot be saved';
  }
  return null;
}

export function hasNullCharacter(v: unknown): boolean {
  // A list, not recursion: a deeply nested body must not run the server out of stack.
  const todo: unknown[] = [v];
  while (todo.length) {
    const x = todo.pop();
    if (typeof x === 'string') { if (x.includes('\u0000')) return true; }
    else if (x && typeof x === 'object' && !Buffer.isBuffer(x)) for (const [k, y] of Object.entries(x)) todo.push(k, y);
  }
  return false;
}
