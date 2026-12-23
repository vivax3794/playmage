import { describe, expect, it } from 'vitest';
import { recognize } from './recognize';

describe('recognize', () => {
  it('reads empty and whitespace input as nothing', () => {
    expect(recognize('')).toEqual({ kind: 'empty' });
    expect(recognize('   \n\t ')).toEqual({ kind: 'empty' });
  });

  it('reads a bare id or a single word as nothing', () => {
    expect(recognize('896184')).toEqual({ kind: 'empty' });
    expect(recognize('E3zZUHuCBUiC2dExO6wn4A')).toEqual({ kind: 'empty' });
  });

  it('reads a link as nothing', () => {
    expect(recognize('https://moxfield.com/decks/E3zZUHuCBUiC2dExO6wn4A')).toEqual({ kind: 'empty' });
    expect(recognize('archidekt.com/decks/3872725/murktide')).toEqual({ kind: 'empty' });
    expect(recognize('https://example.com/a\nhttps://example.com/b')).toEqual({ kind: 'empty' });
  });

  it('reads card lines as a list', () => {
    expect(recognize('4 Lightning Bolt').kind).toBe('list');
    expect(recognize('1x Sol Ring').kind).toBe('list');
    expect(recognize('SB: 2 Duress').kind).toBe('list');
  });

  it('reads a list that mentions a link in a comment as a list', () => {
    expect(recognize('// from https://moxfield.com/decks/abcdefgh\n4 Lightning Bolt\n20 Mountain').kind).toBe('list');
  });

  it('reads names without counts as a list once there are several', () => {
    expect(recognize('Lightning Bolt\nShock').kind).toBe('list');
  });

  it('reads deck files as a list', () => {
    expect(recognize('<?xml version="1.0"?><cockatrice_deck version="1"></cockatrice_deck>').kind).toBe('list');
    expect(recognize('{"data":{"mainBoard":[]}}').kind).toBe('list');
  });
});
