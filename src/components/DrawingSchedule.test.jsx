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

  it('posts each circle with its status, members, and drawing date', async () => {
    mocks.circles.mockResolvedValue({ data: [
      { id: 2, tier: 'gold', circle_number: 1, status: 'filling', current_members: 212, filled_at: null },
      { id: 1, tier: 'silver', circle_number: 1, status: 'filling', current_members: 400, filled_at: '2026-12-10T00:00:00Z' },
      { id: 3, tier: 'diamond', circle_number: 1, status: 'filling', current_members: 0, filled_at: null },
    ], error: null });
    mocks.drawings.mockResolvedValue({ data: [
      { circle_id: 1, drawing_date: '2027-01-05', kind: 'first', status: 'scheduled' },
      { circle_id: 2, drawing_date: null, kind: 'first', status: 'scheduled' },
    ], error: null });
    render(<DrawingSchedule />);

    expect(await screen.findByText('January 5, 2027')).toBeInTheDocument();
    expect(screen.getByText('Posted when the Circle reaches 400')).toBeInTheDocument();
    expect(screen.getByText('400 / 400')).toBeInTheDocument();
    // An empty circle with no date isn't listed.
    expect(screen.queryByText(/diamond/i)).not.toBeInTheDocument();
    // Silver lists before Gold.
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent(/silver 1/i);
  });

  it('stays out of the way if the schedule cannot be loaded', async () => {
    mocks.circles.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const { container } = render(<DrawingSchedule />);
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
