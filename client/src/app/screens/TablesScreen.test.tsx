// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { TableView } from '../../protocol/generated/views';
import { TableRow } from './TablesScreen';

const table = {
  tableName: 'Quick best of one (testing some custom client work, so miiiiiight have issues.)',
  gameType: 'Two Player Duel',
  deckType: 'Constructed - Modern',
  controllerName: 'host',
  seats: [],
} as unknown as TableView;

describe('TableRow', () => {
  afterEach(cleanup);

  test('shows the whole name and details on hover', () => {
    render(<TableRow table={table} />);
    expect(screen.getByRole('heading').getAttribute('title')).toBe(table.tableName);
    expect(screen.getByText('Two Player Duel · Modern · host').getAttribute('title')).toBe('Two Player Duel · Modern · host');
  });
});
