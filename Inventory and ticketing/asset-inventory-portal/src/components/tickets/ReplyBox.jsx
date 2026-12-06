import { useState } from 'react';
import Icon from '../ui/Icon';

// Reply composer. Staff can switch between a public reply (the requester
// sees it and gets an email) and an internal note (staff only).
export default function ReplyBox({ onSend, allowInternal = false, placeholder = 'Write a reply…', disabled }) {
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await onSend(text.trim(), internal ? 'internal' : 'public');
      setText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`card overflow-hidden ${internal ? 'ring-2 ring-amber-300 dark:ring-amber-500/40' : ''}`}>
      {allowInternal && (
        <div className="flex gap-1 border-b border-slate-100 bg-slate-50/70 p-1.5 dark:border-slate-800 dark:bg-slate-800/40">
          <button type="button" onClick={() => setInternal(false)} className={`btn btn-sm ${!internal ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : 'btn-ghost'}`}>
            <Icon name="chat" className="h-4 w-4" /> Reply to requester
          </button>
          <button type="button" onClick={() => setInternal(true)} className={`btn btn-sm ${internal ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200' : 'btn-ghost'}`}>
            <Icon name="lock" className="h-4 w-4" /> Internal note
          </button>
        </div>
      )}
      <textarea
        rows={3}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send();
        }}
        placeholder={internal ? 'Only staff can see internal notes…' : placeholder}
        className="block w-full resize-y border-0 bg-transparent px-4 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
      />
      <div className="flex items-center justify-between gap-2 px-3 pb-3">
        <span className="hidden text-xs text-slate-400 sm:inline">Ctrl/⌘ + Enter to send</span>
        <button type="button" onClick={send} disabled={sending || !text.trim() || disabled} className="btn btn-primary ml-auto">
          <Icon name="send" className="h-4 w-4" />
          {sending ? 'Sending…' : internal ? 'Add note' : 'Send reply'}
        </button>
      </div>
    </div>
  );
}
