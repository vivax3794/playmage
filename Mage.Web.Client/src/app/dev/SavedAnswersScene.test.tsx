import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { loadTestCatalog } from '../../test/catalog';
import { useDeckAnswers } from '../stores/deckAnswers';
import { SavedAnswersScene } from './SavedAnswersScene';

describe('SavedAnswersScene', () => {
  it("seeds a deck with the captures' triggers, three of them in its order", () => {
    loadTestCatalog();
    render(<SavedAnswersScene />);
    const seen = Object.keys(useDeckAnswers.getState().seen['dev-saved-answers'] ?? {});
    expect(seen.length).toBeGreaterThan(3);
    expect(useDeckAnswers.getState().triggers['dev-saved-answers']).toHaveLength(3);
    expect(screen.getByRole('dialog', { name: 'Saved answers' })).toBeTruthy();
  });
});
