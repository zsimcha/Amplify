import { describe, it, expect } from 'vitest';
import { describeCancellation, formatDrawingDate, upcomingEntriesBySubscription } from './membership';

describe('describeCancellation', () => {
  it('tells a member who paid for the upcoming drawing that they stay in it until it is held', () => {
    expect(describeCancellation({ status: 'cancelling', still_entered: true, drawing_date: '2026-12-07' }))
      .toBe("Your membership is cancelled and you won't be charged again. You're still in the drawing on December 7, 2026, which you've already paid for, and your membership ends after it.");
  });

  it("names the circle's first drawing when it isn't scheduled yet (filling circle)", () => {
    expect(describeCancellation({ status: 'cancelling', still_entered: true, drawing_date: null }))
      .toBe("Your membership is cancelled and you won't be charged again. You're still in your circle's first drawing, which you've already paid for, and your membership ends after it.");
  });

  it("keeps a filling circle's unscheduled first-drawing entry in the message", () => {
    expect(describeCancellation({ status: 'cancelled', still_entered: true, drawing_date: null }))
      .toBe("Your membership has been cancelled and you won't be charged again. Your entry in your circle's first drawing still counts.");
  });

  it('mentions a scheduled drawing that a cancelled member is still entered in', () => {
    expect(describeCancellation({ status: 'cancelled', still_entered: true, drawing_date: '2027-01-05' }))
      .toMatch(/still entered in the drawing on January 5, 2027/);
  });

  it('falls back to the plain message when nothing is still entered (or the server is older)', () => {
    expect(describeCancellation({ status: 'cancelled', still_entered: false })).toBe('Your membership has been cancelled. You will not be charged again.');
    expect(describeCancellation(null)).toBe('Your membership has been cancelled. You will not be charged again.');
  });
});

describe('formatDrawingDate', () => {
  it('formats a calendar date without shifting it across time zones', () => {
    expect(formatDrawingDate('2026-12-07')).toBe('December 7, 2026');
  });
});

describe('upcomingEntriesBySubscription', () => {
  it('keeps the earliest scheduled drawing per membership and ignores held ones', () => {
    const result = upcomingEntriesBySubscription([
      { subscription_id: 1, drawings: { drawing_date: '2026-12-07', status: 'held' } },
      { subscription_id: 1, drawings: { drawing_date: '2027-02-05', status: 'scheduled' } },
      { subscription_id: 1, drawings: { drawing_date: '2027-01-05', status: 'scheduled' } },
      { subscription_id: 2, drawings: { drawing_date: null, status: 'scheduled' } },
      { subscription_id: 3, drawings: null },
    ]);
    expect(result).toEqual({ 1: { date: '2027-01-05' }, 2: { date: null } });
  });

  it('tolerates a missing list', () => {
    expect(upcomingEntriesBySubscription(null)).toEqual({});
  });
});

import { nextDrawingByCircle, describeCircle } from './membership';

describe('nextDrawingByCircle', () => {
  it('picks the earliest scheduled, dated drawing per circle', () => {
    expect(nextDrawingByCircle([
      { circle_id: 1, drawing_date: '2027-02-05', kind: 'monthly', status: 'scheduled' },
      { circle_id: 1, drawing_date: '2027-01-05', kind: 'monthly', status: 'scheduled' },
      { circle_id: 1, drawing_date: '2026-12-07', kind: 'first', status: 'held' },
      { circle_id: 2, drawing_date: null, kind: 'first', status: 'scheduled' },
    ])).toEqual({ 1: { date: '2027-01-05', kind: 'monthly' }, 2: { date: null, kind: 'first' } });
  });
});

describe('describeCircle', () => {
  it('never shows member counts', () => {
    const d = describeCircle({ circle_number: 1, status: 'filling', current_members: 212 }, { date: '2027-03-05' });
    expect(JSON.stringify(d)).not.toMatch(/212|400 members/);
  });

  it('gives a filling circle its backstop date, or the scheduled date once it has filled', () => {
    expect(describeCircle({ circle_number: 2, status: 'filling', filled_at: null }, { date: '2027-03-05' }).detail)
      .toBe('First drawing no later than March 5, 2027, or sooner if the circle fills.');
    expect(describeCircle({ circle_number: 1, status: 'filling', filled_at: '2026-12-10T00:00:00Z' }, { date: '2027-01-05' }).detail)
      .toBe('Your circle is full. First drawing January 5, 2027.');
  });

  it('shows the next drawing for an active circle and explains a retired one', () => {
    expect(describeCircle({ circle_number: 3, status: 'active' }, { date: '2027-01-05' }))
      .toEqual({ name: 'Circle 3', status: 'Active', detail: 'Next drawing January 5, 2027.' });
    expect(describeCircle({ circle_number: 4, status: 'retired' }, null).status).toBe('Retired');
  });
});
