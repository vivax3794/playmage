import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { MatPrint } from './MatPrint';

// stand-ins that say which picture the mat would show
vi.mock('../looks/Art', () => ({
  Art: ({ id, fallback }: { id: string; fallback: React.ReactNode }) => <div data-testid="painting">{id}{fallback}</div>,
}));
vi.mock('../ui/MatPrint', () => ({ MatPrint: ({ card }: { card: { name?: string } | null }) => <div data-testid="print">{card?.name ?? 'none'}</div> }));

const card = { name: 'The Tabernacle at Pendrell Vale' } as never;

describe('MatPrint', () => {
  test('a painting shows the playmat, with its card print as the fallback', () => {
    render(<MatPrint art={{ painting: 'mat-tavern', card }} />);
    expect(screen.getByTestId('painting').firstChild?.textContent).toBe('mat-tavern');
    expect(screen.getByTestId('print').textContent).toBe('The Tabernacle at Pendrell Vale');
  });

  test("a card prints the card's art", () => {
    render(<MatPrint art={{ card }} />);
    expect(screen.queryByTestId('painting')).toBeNull();
    expect(screen.getByTestId('print').textContent).toBe('The Tabernacle at Pendrell Vale');
  });

  test('no art prints nothing', () => {
    const { container } = render(<MatPrint art={null} />);
    expect(container.childElementCount).toBe(0);
  });
});
