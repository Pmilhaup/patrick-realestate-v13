// Client portal: the page's own writes (to-do answers, Home Book, intake, showing blocks), to the same site only.
const base = location.pathname.replace(/\/+$/, '');
export const fileUrl = (id, dl) => `${base}/file/${encodeURIComponent(id)}${dl ? '?dl=1' : ''}`;

export async function post(what, fd, opts = {}) {
  const r = await fetch(`${base}/${what}`, { method: 'POST', body: fd, credentials: 'same-origin', headers: { Accept: 'application/json' }, keepalive: !!opts.keepalive });
  if (r.status === 401) { location.reload(); throw new Error('signed out'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || 'not saved');
  return j;
}

// Answers saved as you type: changes wait a moment, then go in one request. status(state, message) reports
// 'dirty', 'saving', 'saved' or 'error'. Leaving the page sends what is still waiting.
export function saver(what, status) {
  const dirty = new Map();
  let timer = 0, busy = false;
  const flush = async (keepalive = false) => {
    clearTimeout(timer);
    if (busy || !dirty.size) return;
    busy = true;
    const batch = [...dirty].slice(0, 80);
    for (const [k] of batch) dirty.delete(k);
    const fd = new FormData();
    for (const [k, v] of batch) { fd.append('k', k); fd.append('v', v); }
    status('saving');
    try {
      await post(what, fd, { keepalive });
      status(dirty.size ? 'saving' : 'saved');
    } catch (e) {
      for (const [k, v] of batch) if (!dirty.has(k)) dirty.set(k, v);
      status('error', e.message);
    }
    busy = false;
    if (dirty.size) timer = setTimeout(flush, 1500);
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
  return {
    set(k, v) { dirty.set(k, v); clearTimeout(timer); timer = setTimeout(flush, 900); status('dirty'); },
    flush,
    pending: () => dirty.size > 0,
  };
}

// The words a saver's status shows.
export function savedWords(state, msg) {
  if (state === 'dirty' || state === 'saving') return 'Saving…';
  if (state === 'saved') return `Saved ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  if (state === 'error') return `Not saved yet: ${msg || 'try again in a moment'}. Your answers stay on this page.`;
  return '';
}
