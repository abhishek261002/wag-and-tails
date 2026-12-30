import { inputProblem } from './clean-input';

describe('inputProblem', () => {
  it('treats a missing or null body as an empty form', () => {
    for (const body of [undefined, null]) {
      const req: { body?: unknown } = { body };
      expect(inputProblem(req, false)).toBeNull();
      expect(req.body).toEqual({});
    }
  });
  it('refuses text, numbers and lists', () => {
    for (const body of ['x', 5, true, []]) expect(inputProblem({ body }, false)).toMatch(/format/);
  });
  it('refuses the null character anywhere', () => {
    expect(inputProblem({ body: { a: [{ b: 'x\u0000' }] } }, false)).toMatch(/character/);
    expect(inputProblem({ body: {}, query: { city: '\u0000' } }, false)).toMatch(/character/);
  });
  it('lets ordinary input and photo uploads through', () => {
    expect(inputProblem({ body: { note: 'नमस्ते 😀', n: 1, d: null } }, false)).toBeNull();
    expect(inputProblem({ body: undefined }, true)).toBeNull();
  });
  it('copes with very deep nesting', () => {
    let deep: unknown = 'x';
    for (let i = 0; i < 50_000; i++) deep = [deep];
    expect(inputProblem({ body: { deep } }, false)).toBeNull();
  });
});
