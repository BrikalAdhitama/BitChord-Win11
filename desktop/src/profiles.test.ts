import { describe, expect, it } from 'vitest';
import { makeProfileId, sanitizeProfileName } from './profiles';

describe('profiles helpers', () => {
  it('sanitizes whitespace and clamps long profile names', () => {
    expect(sanitizeProfileName('   Second   Account  ')).toBe('Second Account');
    expect(sanitizeProfileName('')).toBe('');
    expect(sanitizeProfileName(null)).toBe('');
    expect(sanitizeProfileName('a'.repeat(50)).length).toBe(32);
  });

  it('generates unique URL-safe profile ids that never collide with default', () => {
    const existing = new Set(['default']);
    const id1 = makeProfileId('Work Chill', existing);
    expect(id1).toMatch(/^work-chill-[a-z0-9]+$/);
    existing.add(id1);
    const id2 = makeProfileId('Work Chill', existing);
    expect(id2).not.toBe(id1);
    expect(id2).not.toBe('default');
  });
});
