// Live link between the teacher's screen and the phones. Uses Supabase "broadcast"
// messages: they pass through and are never written to the database.
//   game-CODE      teacher -> phones (question, results). The right answer is sent only after time is up.
//   game-CODE-in   phones -> teacher (join, answer). Only the teacher listens here.
import { sb } from '../supa.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const rid = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => LETTERS[x % LETTERS.length]).join('');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const joinLink = (code) => `${location.origin}${location.pathname}#/play/${code}`;

function listen(topic, onMsg, onStatus) {
  const ch = sb.channel(topic, { config: { broadcast: { self: false } } });
  ch.on('broadcast', { event: 'm' }, ({ payload }) => { try { onMsg(payload || {}); } catch (e) { console.warn('game message', e); } });
  ch.subscribe((s) => onStatus?.(s === 'SUBSCRIBED'));
  return ch;
}

export function hostLink(code, { onMessage, onStatus }) {
  const up = listen(`game-${code}-in`, onMessage, null); let ready = false;
  const down = listen(`game-${code}`, () => {}, (ok) => { ready = ok; onStatus?.(ok); });
  return { send: (payload) => { if (ready) down.send({ type: 'broadcast', event: 'm', payload }); }, close: () => { sb.removeChannel(up); sb.removeChannel(down); } };
}

export function playerLink(code, { onMessage, onStatus }) {
  const ch = listen(`game-${code}`, onMessage, onStatus);
  // Sent as a small web request, so phones do not receive each other's answers.
  const send = async (payload, tries = 3) => {
    try {
      const r = await fetch(`${SUPABASE_URL}/realtime/v1/api/broadcast`, { method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ topic: `game-${code}-in`, event: 'm', payload }] }) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return true;
    } catch (e) { if (tries <= 1) return false; await new Promise((d) => { setTimeout(d, 500 + Math.random() * 700); }); return send(payload, tries - 1); }
  };
  return { send, close: () => sb.removeChannel(ch) };
}
