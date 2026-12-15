import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), rpc: vi.fn(), navigate: vi.fn(), from: vi.fn() }));

vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => mocks.navigate }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => mocks.useAuth() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: (...a) => mocks.rpc(...a), from: (...a) => mocks.from(...a) } }));
vi.mock('../../components/layout/SecondaryNavbar', () => ({ default: () => <nav /> }));

import AdminPage from './AdminPage';

const circles = [
  { id: 13, tier: 'silver', circle_number: 1, status: 'filling', current_members: 120, active_members: 118, ending_members: 2, held_seats: 0, backstop_end_date: null, filled_at: null, next_drawing: { id: 1, date: null, kind: 'first' } },
];
const drawings = [
  { id: 9, tier: 'gold', circle_number: 1, kind: 'first', drawing_date: '2026-12-07', status: 'scheduled', due: true, paid_entries: 400 },
];

function rpcImpl(name) {
  if (name === 'is_admin') return Promise.resolve({ data: true, error: null });
  if (name === 'admin_list_circles') return Promise.resolve({ data: circles, error: null });
  if (name === 'admin_list_drawings') return Promise.resolve({ data: drawings, error: null });
  if (name === 'admin_mark_drawing_held') return Promise.resolve({ data: { success: true, circle_status: 'active', cancellations_completed: 2, members_moved: 0 }, error: null });
  if (name === 'admin_set_circle_backstop') return Promise.resolve({ data: '2027-03-05', error: null });
  return Promise.resolve({ data: null, error: null });
}

const renderPage = () => render(<MemoryRouter><AdminPage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useAuth.mockReturnValue({ user: { email: 'admin@example.com' }, loading: false });
  mocks.rpc.mockImplementation(rpcImpl);
  mocks.from.mockReturnValue({ select: () => Promise.resolve({ data: [{ id: 1, tier: 'gold', status: 'active' }], error: null }) });
});

describe('AdminPage', () => {
  it('sends signed-out visitors to sign in', async () => {
    mocks.useAuth.mockReturnValue({ user: null, loading: false });
    renderPage();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/login', expect.objectContaining({ replace: true })));
  });

  it('shows nothing to signed-in non-admins', async () => {
    mocks.rpc.mockImplementation((name) => (name === 'is_admin' ? Promise.resolve({ data: false, error: null }) : rpcImpl(name)));
    renderPage();
    expect(await screen.findByText("You don't have access to this page.")).toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalledWith('admin_list_circles');
  });

  it('flags a filling circle with no backstop and a drawing that is due', async () => {
    renderPage();
    expect(await screen.findByText(/has no Backstop End Date/)).toBeInTheDocument();
    expect(screen.getByText(/mark it as drawn/)).toBeInTheDocument();
  });

  it('marks a due drawing as drawn only after confirming', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('tab', { name: 'Circles & Drawings' }));
    await userEvent.click(await screen.findByRole('button', { name: /Mark as drawn/ }));
    expect(mocks.rpc).not.toHaveBeenCalledWith('admin_mark_drawing_held', expect.anything());

    await userEvent.click(screen.getByRole('button', { name: 'Yes, mark as drawn' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('admin_mark_drawing_held', { p_drawing_id: 9 }));
    expect(await screen.findByText(/marked as drawn\. The circle is now active\. 2 cancelled membership/)).toBeInTheDocument();
  });

  it("saves a circle's backstop date", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('tab', { name: 'Circles & Drawings' }));
    const input = await screen.findByLabelText('Backstop End Date for Silver Circle 1');
    await userEvent.type(input, '2027-03-05');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('admin_set_circle_backstop', { p_circle_id: 13, p_backstop: '2027-03-05' }));
  });
});
