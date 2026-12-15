// Membership display helpers shared by My Account (kept out of the page file
// so they can be unit tested on their own).

// "2026-12-07" -> "December 7, 2026" (drawing dates are calendar dates, not instants).
export const formatDrawingDate = (isoDate) =>
  new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

// What a member is told right after cancelling. Contributions are never
// refunded, so anything already paid for still counts (Official Rules §6):
// in an Active circle that keeps them in the upcoming drawing until it's held;
// in a Filling circle their first-drawing entry stays valid.
export function describeCancellation(result) {
  const when = result?.drawing_date ? ` on ${formatDrawingDate(result.drawing_date)}` : '';
  if (result?.status === 'cancelling') {
    const drawing = result.drawing_date ? `the drawing${when}` : "your circle's first drawing";
    return `Your membership is cancelled and you won't be charged again. You're still in ${drawing}, which you've already paid for, and your membership ends after it.`;
  }
  if (result?.still_entered) {
    return result.drawing_date
      ? `Your membership has been cancelled and you won't be charged again. You're still entered in the drawing${when} you've already paid for.`
      : "Your membership has been cancelled and you won't be charged again. Your entry in your circle's first drawing still counts.";
  }
  return 'Your membership has been cancelled. You will not be charged again.';
}

// Earliest not-yet-held drawing each membership has a paid entry in, keyed by
// subscription id ({ date: 'YYYY-MM-DD' | null }; null = a first drawing that
// isn't scheduled yet).
export function upcomingEntriesBySubscription(entries) {
  const result = {};
  (entries || []).forEach((e) => {
    const d = e.drawings;
    if (!d || d.status !== 'scheduled') return;
    const prev = result[e.subscription_id];
    if (!prev || (d.drawing_date && (!prev.date || d.drawing_date < prev.date))) {
      result[e.subscription_id] = { date: d.drawing_date || null };
    }
  });
  return result;
}

// Earliest not-yet-held drawing per circle, keyed by circle id
// ({ date: 'YYYY-MM-DD' | null, kind }). A first drawing with no date yet is
// kept only when the circle has nothing dated.
export function nextDrawingByCircle(drawings) {
  const result = {};
  (drawings || []).forEach((d) => {
    if (d.status !== 'scheduled') return;
    const prev = result[d.circle_id];
    const better = !prev
      || (d.drawing_date && (!prev.date || d.drawing_date < prev.date));
    if (better) result[d.circle_id] = { date: d.drawing_date || null, kind: d.kind };
  });
  return result;
}

// One-line summary of a member's circle for My Account. Deliberately shows no
// member counts (kept private until there's traction to show).
// `circle` is { circle_number, status, filled_at? }.
export function describeCircle(circle, nextDrawing) {
  if (!circle) return null;
  const name = `Circle ${circle.circle_number}`;
  const date = nextDrawing?.date ? formatDrawingDate(nextDrawing.date) : null;

  if (circle.status === 'filling') {
    let detail;
    if (date && circle.filled_at) detail = `Your circle is full. First drawing ${date}.`;
    else if (date) detail = `First drawing no later than ${date}, or sooner if the circle fills.`;
    else detail = 'First drawing date coming soon.';
    return { name, status: 'Filling', detail };
  }
  if (circle.status === 'active') {
    return { name, status: 'Active', detail: date ? `Next drawing ${date}.` : 'Next drawing date coming soon.' };
  }
  if (circle.status === 'retired') {
    return {
      name,
      status: 'Retired',
      detail: "This circle's guaranteed drawing has been held. You'll be moved into an active circle as soon as a seat opens.",
    };
  }
  return { name, status: circle.status, detail: '' };
}
