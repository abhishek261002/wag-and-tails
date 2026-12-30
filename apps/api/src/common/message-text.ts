import { BadRequestException } from '@nestjs/common';

/** Text a person typed: trimmed, not blank, and never longer than `max`. */
export function typedText(v: unknown, what: string, max: number): string {
  if (typeof v !== 'string' || !v.trim()) throw new BadRequestException(`Please write ${what}`);
  const t = v.trim();
  if (t.length > max) throw new BadRequestException(`Please keep ${what} under ${max} characters`);
  return t;
}

export const MAX_MESSAGE = 4000;

/** A chat message. Blank is fine only when a photo is attached. */
export const messageText = (v: unknown, hasFile: boolean): string =>
  hasFile && (v === undefined || v === null || (typeof v === 'string' && !v.trim())) ? '' : typedText(v, 'a message', MAX_MESSAGE);
