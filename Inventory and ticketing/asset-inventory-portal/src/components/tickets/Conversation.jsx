import { useState } from 'react';
import Avatar from '../ui/Avatar';
import Icon from '../ui/Icon';

export function timeAgo(ts) {
  const d = ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : null;
  if (!d) return 'just now';
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fullDate(ts) {
  const d = ts?.toDate ? ts.toDate() : null;
  return d ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

function Message({ item, mine, staffView, canEdit, canDelete, onEdit, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.content);
  const internal = item.visibility === 'internal';

  if (item.type === 'system') {
    return (
      <div className="flex items-center gap-3 py-1 text-xs text-slate-500 dark:text-slate-400">
        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        <span className="flex items-center gap-1.5 text-center">
          <Icon name="clock" className="h-3.5 w-3.5" /> {item.content}
          <span className="text-slate-400 dark:text-slate-500" title={fullDate(item.createdAt)}>· {timeAgo(item.createdAt)}</span>
        </span>
        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  const name = item.authorName || item.authorEmail;
  const bubble = internal
    ? 'border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10'
    : mine
      ? 'bg-brand-600 text-white'
      : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800';

  return (
    <div className={`flex gap-3 ${mine ? 'flex-row-reverse' : ''}`}>
      <Avatar name={name} size="sm" />
      <div className={`flex max-w-[85%] flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`}>
        <div className={`flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 ${mine ? 'flex-row-reverse' : ''}`}>
          <span className="font-semibold text-slate-700 dark:text-slate-200">{mine ? 'You' : name}</span>
          <span title={fullDate(item.createdAt)}>{timeAgo(item.createdAt)}</span>
          {item.editedAt && <span className="italic">(edited)</span>}
          {internal && staffView && (
            <span className="chip bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"><Icon name="lock" className="h-3 w-3" /> Internal note</span>
          )}
        </div>
        {editing ? (
          <div className="flex w-full min-w-[280px] flex-col gap-2">
            <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className="input" />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  if (!draft.trim()) return;
                  await onEdit(draft.trim());
                  setEditing(false);
                }}
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap shadow-xs ${bubble} ${mine ? 'rounded-tr-md' : 'rounded-tl-md'} ${!mine && !internal ? 'text-slate-800 dark:text-slate-100' : ''} ${internal ? 'text-slate-800 dark:text-amber-50' : ''}`}>
            {item.content}
          </div>
        )}
        {(canEdit || canDelete) && !editing && (
          <div className="flex gap-3 text-xs">
            {canEdit && <button type="button" onClick={() => { setDraft(item.content); setEditing(true); }} className="text-slate-500 hover:text-brand-600">Edit</button>}
            {canDelete && <button type="button" onClick={onDelete} className="text-slate-500 hover:text-red-600">Delete</button>}
          </div>
        )}
      </div>
    </div>
  );
}

// Unified ticket thread: the original description first, then replies,
// internal notes (staff only) and system events in time order.
export default function Conversation({ ticket, comments, meEmail, staffView, isAdmin, showSystem = true, onEdit, onDelete }) {
  const items = comments.filter((c) => showSystem || c.type !== 'system');
  const opener = {
    id: 'description',
    type: 'followup',
    content: ticket.description,
    authorEmail: ticket.requester,
    authorName: ticket.requesterName || ticket.requester,
    createdAt: ticket.createdAt,
    visibility: 'public',
  };
  const lower = (s) => (s || '').toLowerCase();
  return (
    <div className="flex flex-col gap-5">
      {[opener, ...items].map((c) => {
        const mine = lower(c.authorEmail) === lower(meEmail);
        const editable = c.id !== 'description' && c.type !== 'system';
        return (
          <Message
            key={c.id}
            item={c}
            mine={mine}
            staffView={staffView}
            canEdit={editable && mine}
            canDelete={editable && (mine || isAdmin)}
            onEdit={(text) => onEdit?.(c.id, text)}
            onDelete={() => onDelete?.(c.id)}
          />
        );
      })}
    </div>
  );
}
