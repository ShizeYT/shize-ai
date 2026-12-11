// Cloudflare Pages Function: прокси к API ИИ. Ключ хранится в переменных Cloudflare, а не на сайте.
const json = (o, s) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });

export async function onRequestPost({ request, env }) {
  if (!env.API_KEY || !env.MODEL) return json({ error: 'not_configured' }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const msgs = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  if (!msgs.length) return json({ error: 'bad_request' }, 400);
  const imgs = (Array.isArray(body.images) ? body.images : []).slice(0, 4)
    .filter(s => typeof s === 'string' && s.startsWith('data:image/') && s.length < 8e6);
  const out = msgs.map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content || '').slice(0, 30000),
  }));
  if (imgs.length) {
    const last = out[out.length - 1];
    last.content = [{ type: 'text', text: last.content }, ...imgs.map(u => ({ type: 'image_url', image_url: { url: u } }))];
  }
  const model = ({ quick: env.MODEL_FAST, complex: env.MODEL_STRONG })[body.tier] || env.MODEL;
  const base = (env.API_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, '');
  const r = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.API_KEY },
    body: JSON.stringify({ model, messages: out, stream: true }),
  });
  if (!r.ok) return json({ error: 'upstream', status: r.status }, r.status === 429 ? 429 : 502);
  return new Response(r.body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
}
