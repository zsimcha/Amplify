import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ circles: vi.fn(), drawings: vi.fn() }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table) => (table === 'circles'
      ? { select: () => mocks.circles() }
      : { select: () => ({ eq: () => mocks.drawings() }) }),
  },
}));

import DrawingSchedule from './DrawingSchedule';

beforeEach(() => {
  mocks.circles.mockResolvedValue({ data: [], error: null });
  mocks.drawings.mockResolvedValue({ data: [], error: null });
});

describe('DrawingSchedule', () => {
  it('says nothing is scheduled yet before any circle opens', async () => {
    render(<DrawingSchedule />);
    expect(await screen.findByText(/No Circles are open yet/)).toBeInTheDocument();
  });

  it('posts every open circle with its status and drawing date, and no member counts', async () => {
    mocks.circles.mockResolvedValue({ data: [
      { id: 2, tier: 'gold', circle_number: 1, status: 'filling', filled_at: null },
      { id: 1, tier: 'silver', circle_number: 1, status: 'filling', filled_at: '2026-12-10T00:00:00Z' },
      { id: 3, tier: 'diamond', circle_number: 1, status: 'filling', filled_at: null },
      { id: 4, tier: 'gold', circle_number: 2, status: 'retired', filled_at: null },
    ], error: null });
    mocks.drawings.mockResolvedValue({ data: [
      { circle_id: 1, drawing_date: '2027-01-05', kind: 'first', status: 'scheduled' },
      { circle_id: 2, drawing_date: '2027-03-05', kind: 'first', status: 'scheduled' },
    ], error: null });
    render(<DrawingSchedule />);

    expect(await screen.findByText('January 5, 2027')).toBeInTheDocument();
    expect(screen.getByText('No later than March 5, 2027')).toBeInTheDocument();
    expect(screen.getByText('To be posted')).toBeInTheDocument();
    expect(screen.queryByText(/members/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/gold 2/i)).not.toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent(/silver 1/i);
  });

  it('stays out of the way if the schedule cannot be loaded', async () => {
    mocks.circles.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const { container } = render(<DrawingSchedule />);
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
