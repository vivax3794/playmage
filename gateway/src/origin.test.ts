import { describe, expect, test } from 'vitest';
import { originAllowed } from './origin.js';

const none = new Set<string>();

describe('originAllowed', () => {
  test('lets scripts and localhost pages in, and nothing else', () => {
    expect(originAllowed(undefined, none)).toBe(true);
    expect(originAllowed('http://localhost:5173', none)).toBe(true);
    expect(originAllowed('http://127.0.0.1:4173', none)).toBe(true);
    expect(originAllowed('http://[::1]:5173', none)).toBe(true);
    expect(originAllowed('https://example.com', none)).toBe(false);
    expect(originAllowed('http://localhost.example.com', none)).toBe(false);
    expect(originAllowed('null', none)).toBe(false);
  });

  test('with an allow list, takes only its exact origins', () => {
    const allowed = new Set(['https://play.example.com']);
    expect(originAllowed('https://play.example.com', allowed)).toBe(true);
    expect(originAllowed('http://localhost:5173', allowed)).toBe(false);
  });
});
