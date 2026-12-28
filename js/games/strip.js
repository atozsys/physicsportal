// "Quiz games" on the Simulators and Practice pages: live tiles that open the set-up page.
import { h } from '../ui.js';
import { GAMES } from './rules.js';

// base: '#/games' for visitors, '#/me/games' or '#/staff/games' when logged in.
export const gamesHref = (session) => (!session?.profile ? '#/games' : session.profile.role === 'student' ? '#/me/games' : '#/staff/games');
export function gamesStrip(session, { few = false } = {}) {
  const base = gamesHref(session); const list = few ? GAMES.slice(0, 4) : GAMES;
  const pics = list.map((g) => [g.id, h('canvas', { 'aria-hidden': 'true' })]);
  import('./scene.js').then(({ preview }) => pics.forEach(([id, cv]) => preview(cv, id))).catch(() => { /* the names still work */ });
  return h('section', { class: 'game-strip' },
    h('div', { class: 'game-strip-head' }, h('h2', 'Quiz games'), h('span', { class: 'muted' }, 'Past paper questions as a race, alone or with friends and teams.'), h('a', { href: base }, few ? 'All games →' : 'Set up a game →')),
    h('div', { class: 'game-strip-row' }, list.map((g, i) => h('a', { class: 'game-card', href: `${base}?game=${g.id}` }, pics[i][1], h('b', g.name), h('small', g.line)))));
}
