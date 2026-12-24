// MingoVerse client — save manager with autosave, manual save and conflict handling.
import { api, getToken } from './net.js';

export const SaveManager = {
  version: 0,
  data: null,
  slot: 'profile',
  offline: false,
  _timer: null,

  async load() {
    if (!getToken()) return null;
    const s = await api.getSave(this.slot);
    this.version = s.version || 0;
    this.data = s.payload || defaultData();
    return this.data;
  },

  loadLocal() {
    this.offline = true;
    try { this.data = JSON.parse(localStorage.getItem('mv_local_save')) || defaultData(); }
    catch (e) { this.data = defaultData(); }
    this.version = 0;
    return this.data;
  },

  _persistLocal() {
    if (this.offline) localStorage.setItem('mv_local_save', JSON.stringify(this.data));
  },

  // debounced autosave (every change schedules a save in 5s)
  touch() {
    this._persistLocal();
    if (this.offline || !getToken()) return;
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.save(), 5000);
  },

  async save() {
    this._persistLocal();
    if (this.offline || !getToken() || !this.data) return { ok: true, offline: true };
    try {
      const r = await api.putSave(this.slot, this.version, this.data);
      if (r.status === 409) {
        // conflict: take server copy if newer (server wins to avoid losing cross-device progress)
        const merged = r.body.serverPayload;
        if (merged && merged.story && this.data.story) {
          // simple merge: keep union of completed chapters, max playtime
          merged.story.done = [...new Set([...(merged.story.done || []), ...(this.data.story.done || [])])];
          merged.playtime_ms = Math.max(merged.playtime_ms || 0, this.data.playtime_ms || 0);
          merged.inventory = deepMerge(merged.inventory, this.data.inventory);
        }
        this.data = merged;
        this.version = r.body.serverVersion;
        const r2 = await api.putSave(this.slot, this.version, this.data);
        this.version = r2.body.version;
        return { ok: true, merged: true };
      }
      this.version = r.body.version;
      return { ok: true };
    } catch (e) {
      console.warn('save failed', e);
      return { ok: false, error: e.message };
    }
  },

  addReward(kind, id) {
    const inv = this.data.inventory;
    const arr = kind === 'vehicle' ? inv.vehicles : kind === 'weapon' ? inv.weapons : kind === 'saber' ? inv.sabers : inv.collectibles;
    if (!arr.includes(id)) arr.push(id);
    this.touch();
  },

  completeChapter(chId) {
    if (!this.data.story.done.includes(chId)) this.data.story.done.push(chId);
    const ch = this.data.story.done.length;
    const order = ['c1','c2','c3','c4','c5','c6','c7','c8'];
    this.data.story.chapter = order[Math.min(ch, order.length - 1)];
    this.touch();
  },
};

function defaultData() {
  return {
    name: 'Invitado', story: { chapter: 'c1', done: [], decisions: {} },
    inventory: { vehicles: ['kart-comet', 'f1-meteor'], weapons: ['w-pulse-pistol'], sabers: ['s-classic'], collectibles: [] },
    garage: { selected: 'kart-comet', paint: '#ff5252', rims: 'a' },
    base: { level: 1, decor: [] }, ship: { level: 1, modules: ['nav'] },
    settings: { quality: 'medium', fps: 60, controls: 'keyboard', assist: 'arcade' },
    playtime_ms: 0,
  };
}

function deepMerge(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b])];
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = deepMerge(a[k], b[k]);
    return out;
  }
  return b ?? a;
}
