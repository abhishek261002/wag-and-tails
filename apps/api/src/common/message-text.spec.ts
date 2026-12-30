import { messageText, typedText } from './message-text.js';

describe('typed messages', () => {
  it('trims and keeps normal text', () => expect(messageText('  hello\nthere ', false)).toBe('hello\nthere'));
  it.each([undefined, null, 5, {}, '', '   '])('refuses %p without a photo', (v) => expect(() => messageText(v, false)).toThrow('write a message'));
  it('allows a photo with no words', () => expect([undefined, '', '  '].map((v) => messageText(v, true))).toEqual(['', '', '']));
  it('refuses very long text', () => {
    expect(() => messageText('a'.repeat(4001), true)).toThrow('4000');
    expect(typedText('a'.repeat(200), 'a subject', 200)).toHaveLength(200);
  });
});
