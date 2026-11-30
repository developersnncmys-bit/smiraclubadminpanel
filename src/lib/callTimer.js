/**
 * Timing a call made from the panel.
 *
 * A website — even one installed on the home screen — may not read the
 * phone's call log, so the duration is measured: the moment Call is tapped
 * is noted, and when the person comes back to the panel the time away is the
 * call (ringing included). The "Call finished" box then lets them correct it
 * and say how it went. Kept in localStorage because the phone may reload the
 * panel while the dialler is in front.
 */
const KEY = 'smira:call';

export function startCall(lead) {
  if (!lead?.id) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ id: lead.id, _id: lead._id, name: lead.name, phone: lead.phone, at: Date.now() }));
  } catch {
    /* storage blocked: the call still goes, untimed */
  }
  window.dispatchEvent(new Event('smira:call-started'));
}

export function pendingCall() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!c?.at) return null;
    // Older than 3 hours: nobody was on that call; forget it.
    if (Date.now() - c.at > 3 * 3600 * 1000) {
      localStorage.removeItem(KEY);
      return null;
    }
    return c;
  } catch {
    return null;
  }
}

export function clearCall() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

export const mmss = (s) => {
  const n = Math.max(0, Math.round(s));
  const m = Math.floor(n / 60);
  return m ? `${m}m ${String(n % 60).padStart(2, '0')}s` : `${n}s`;
};
