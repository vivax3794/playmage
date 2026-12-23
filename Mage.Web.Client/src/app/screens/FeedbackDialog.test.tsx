// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { api } from '../connection';
import { useSession } from '../stores/session';
import { FeedbackDialog } from './FeedbackDialog';

describe('FeedbackDialog', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test('sends the first line as the title, the page with the message, and no email', async () => {
    useSession.setState({ userName: 'me' });
    const send = vi.spyOn(api, 'sendFeedback').mockResolvedValue(undefined as never);
    render(<FeedbackDialog open onOpenChange={vi.fn()} />);

    const long = 'The stack covers my hand when three spells are waiting to resolve';
    fireEvent.change(screen.getByRole('textbox', { name: 'Your feedback' }), { target: { value: `${long}\nSecond line` } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const [userName, title, type, message, email] = send.mock.calls[0];
    expect(userName).toBe('me');
    expect(title).toBe(`${long.slice(0, 59)}…`);
    expect(type).toBe('bug');
    expect(message).toMatch(new RegExp(`^${long}\\nSecond line\\n\\n${window.location.pathname} · `));
    expect(email).toBeNull();
  });
});
