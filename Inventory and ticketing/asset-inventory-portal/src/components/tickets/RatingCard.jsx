import { useState } from 'react';
import StarRating from '../ui/StarRating';
import Icon from '../ui/Icon';
import { submitRating } from '../../lib/tickets';

export default function RatingCard({ ticket, onReopen }) {
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (ticket.rating) {
    return (
      <div className="card flex flex-col gap-2 p-5">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">Thanks for your feedback!</p>
        <StarRating value={ticket.rating} readOnly size="h-6 w-6" />
        {ticket.feedback && <p className="text-sm text-slate-600 italic dark:text-slate-300">&ldquo;{ticket.feedback}&rdquo;</p>}
      </div>
    );
  }

  const save = async () => {
    if (!rating) return setError('Pick a star rating first.');
    setSaving(true);
    setError('');
    try {
      await submitRating(ticket, rating, feedback);
    } catch {
      setError('Could not save your rating. Please try again.');
      setSaving(false);
    }
  };

  return (
    <div className="card relative overflow-hidden p-6">
      <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-amber-300/20 blur-2xl" />
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
          <Icon name="star" className="h-5 w-5" fill="currentColor" />
        </span>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">How did we do?</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">Your request has been resolved. Please rate the support you received.</p>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-3">
        <StarRating value={rating} onChange={setRating} />
        <textarea rows={2} className="input" placeholder="Anything we could do better? (optional)" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onReopen ? (
            <button type="button" onClick={onReopen} className="text-sm font-medium text-slate-500 hover:text-brand-600">Not fixed? Reopen this request</button>
          ) : <span />}
          <button type="button" onClick={save} disabled={saving} className="btn btn-primary">{saving ? 'Submitting…' : 'Submit feedback'}</button>
        </div>
      </div>
    </div>
  );
}
