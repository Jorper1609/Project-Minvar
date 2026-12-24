// MingoVerse client — API helper + local token storage.
const API = '/api';

export function getToken() { return localStorage.getItem('mv_token'); }
export function setToken(t) { t ? localStorage.setItem('mv_token', t) : localStorage.removeItem('mv_token'); }

async function req(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const tok = getToken();
  if (tok) headers.Authorization = 'Bearer ' + tok;
  const r = await fetch(API + path, { ...opts, headers });
  let body = null;
  try { body = await r.json(); } catch (e) { /* empty */ }
  if (!r.ok && r.status !== 409) throw new Error((body && body.error) || ('HTTP ' + r.status));
  return { status: r.status, body };
}

export const api = {
  register: (b) => req('/register', { method: 'POST', body: JSON.stringify(b) }),
  login: (b) => req('/login', { method: 'POST', body: JSON.stringify(b) }),
  logout: () => req('/logout', { method: 'POST' }),
  me: () => req('/me').then(x => x.body),
  getSave: (slot) => req(`/save/${slot}`).then(x => x.body),
  putSave: (slot, version, payload) => req(`/save/${slot}`, { method: 'PUT', body: JSON.stringify({ version, payload }) }),
  maps: (q) => req('/maps?' + q).then(x => x.body),
  map: (id) => req('/map/' + id).then(x => x.body),
  vehicles: () => req('/vehicles').then(x => x.body),
  weapons: () => req('/weapons').then(x => x.body),
  sabers: () => req('/sabers').then(x => x.body),
  story: () => req('/story').then(x => x.body),
  events: () => req('/events').then(x => x.body),
  result: (b) => req('/result', { method: 'POST', body: JSON.stringify(b) }).then(x => x.body),
  leaderboard: (board) => req('/leaderboard/' + encodeURIComponent(board)).then(x => x.body),
  rankings: () => req('/rankings/global').then(x => x.body),
  friends: () => req('/friends').then(x => x.body),
  friendAdd: (username) => req('/friends/add', { method: 'POST', body: JSON.stringify({ username }) }),
  friendRemove: (id) => req('/friends/remove', { method: 'POST', body: JSON.stringify({ id }) }),
  searchUsers: (q) => req('/users/search?q=' + encodeURIComponent(q)).then(x => x.body),
  customMaps: () => req('/custom-maps').then(x => x.body),
  saveCustomMap: (b) => req('/custom-map', { method: 'POST', body: JSON.stringify(b) }).then(x => x.body),
  spend: (reason) => req('/spend', { method: 'POST', body: JSON.stringify({ reason }) }),
  transactions: () => req('/transactions').then(x => x.body),
};
