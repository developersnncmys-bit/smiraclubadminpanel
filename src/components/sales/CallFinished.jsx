import { useEffect, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import { useApp } from '../../store/AppStore.jsx';
import { pendingCall, clearCall, mmss } from '../../lib/callTimer.js';

const OUTCOMES = ['Connected', 'Not answered', 'Busy', 'Switched off', 'Call back later', 'Wrong number'];

/**
 * Shown when somebody comes back to the panel after tapping Call on a lead:
 * how long they were away (the call, ringing included), to correct if need
 * be, and how it went. Saved on the lead's history with the duration.
 */
export default function CallFinished() {
  const { logActivity } = useApp();
  const [call, setCall] = useState(null);
  const [min, setMin] = useState(0);
  const [sec, setSec] = useState(0);
  const [outcome, setOutcome] = useState('Connected');
  const [note, setNote] = useState('');

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const c = pendingCall();
      if (!c) return;
      const away = Math.round((Date.now() - c.at) / 1000);
      if (away < 4) return; // the dialler has not even opened yet
      setCall(c);
      setMin(Math.floor(away / 60));
      setSec(away % 60);
      setOutcome(away < 20 ? 'Not answered' : 'Connected');
      setNote('');
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
    };
  }, []);

  if (!call) return null;
  const seconds = Math.max(0, Number(min || 0) * 60 + Number(sec || 0));
  const talked = outcome === 'Connected' ? seconds : 0;

  const save = () => {
    const text = `Call · ${outcome}${outcome === 'Connected' ? ` · ${mmss(seconds)}` : ''}${note.trim() ? ` — ${note.trim()}` : ''}`;
    logActivity(call.id, text, 'call', { seconds: talked, outcome }, { id: call.id, _id: call._id, name: call.name, phone: call.phone });
    clearCall();
    setCall(null);
  };
  const skip = () => {
    clearCall();
    setCall(null);
  };

  return (
    <Modal
      open
      onClose={skip}
      title={`Call with ${call.name || 'the customer'}`}
      subtitle="How long it lasted — measured from when you tapped Call, so correct it if needed"
      size="sm"
      footer={
        <div className="flex items-center gap-2">
          <button className="btn-action" onClick={save}><PhoneCall size={15} /> Save call</button>
          <button className="btn-line" onClick={skip}>I did not call</button>
        </div>
      }
    >
      <p className="label">Duration</p>
      <div className="flex items-center gap-2">
        <input type="number" min="0" className="input w-20 text-center" value={min} onChange={(e) => setMin(e.target.value)} />
        <span className="text-sm text-ink-500">min</span>
        <input type="number" min="0" max="59" className="input w-20 text-center" value={sec} onChange={(e) => setSec(e.target.value)} />
        <span className="text-sm text-ink-500">sec</span>
      </div>

      <p className="label mt-4">How did it go?</p>
      <div className="flex flex-wrap gap-2">
        {OUTCOMES.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => setOutcome(o)}
            className={`chip ${outcome === o ? 'border-brand-600 bg-brand-50 text-brand-700' : 'text-ink-600'}`}
          >
            {o}
          </button>
        ))}
      </div>

      <label className="mt-4 block">
        <span className="label">Note (optional)</span>
        <textarea className="input min-h-[64px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was discussed…" />
      </label>
    </Modal>
  );
}
