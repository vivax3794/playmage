// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from 'vitest';
import { useCoach } from './coach';

beforeEach(() => {
  localStorage.clear();
  useCoach.setState({ seen: [], guided: false });
});

describe('the guided game', () => {
  test('remembers the tips it showed, and starts over when a new guided game begins', () => {
    useCoach.getState().setGuided(true);
    useCoach.getState().markSeen('mulligan');
    useCoach.getState().markSeen('mulligan');
    expect(useCoach.getState().seen).toEqual(['mulligan']);
    expect(JSON.parse(localStorage.getItem('playmat.coach')!)).toEqual({ seen: ['mulligan'] });

    useCoach.getState().setGuided(true);
    expect(useCoach.getState().seen).toEqual([]);
  });

  test('stops when finished', () => {
    useCoach.getState().setGuided(true);
    useCoach.getState().finish();
    expect(useCoach.getState().guided).toBe(false);
  });
});
