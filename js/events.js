// Lightweight event bus exposed as game.events for Motion Designer & Sound Board Specialist hooks.
export class EventBus {
  constructor(maxHistory = 128) {
    this._map = new Map();
    this._maxHistory = maxHistory;
    this.history = [];
  }
  on(event, fn) {
    if (typeof fn !== 'function') return () => {};
    let set = this._map.get(event);
    if (!set) { set = new Set(); this._map.set(event, set); }
    set.add(fn);
    return () => this.off(event, fn);
  }
  once(event, fn) {
    const off = this.on(event, payload => { off(); fn(payload); });
    return off;
  }
  off(event, fn) {
    const set = this._map.get(event);
    if (!set) return;
    if (fn) set.delete(fn);
    else set.clear();
  }
  emit(event, payload = {}) {
    const rec = { event, time: performance.now(), ...payload };
    this.history.push(rec);
    if (this.history.length > this._maxHistory) this.history.shift();
    const set = this._map.get(event);
    if (set && set.size) {
      for (const fn of [...set]) {
        try { fn(payload, event); } catch (e) { console.warn('[events]', event, e); }
      }
    }
    const any = this._map.get('*');
    if (any && any.size) {
      for (const fn of [...any]) {
        try { fn(payload, event); } catch (e) { console.warn('[events:*]', event, e); }
      }
    }
    return rec;
  }
}
