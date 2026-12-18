/*
 * Data of the menu screens, so going back to one shows it at once and where
 * it was, without asking Crunchyroll again. Only data and positions are kept
 * (no hidden screens: memory stays low on older TVs); the screen is drawn
 * again from them.
 *
 * Data gets old after a while (ttl) or when something changes it: watching
 * (progress, continue watching), the watchlist, the history. Switching
 * profile, signing out or changing the language clears everything.
 */
window.screenCache = {
  minutes: {
    home: 10,
    mylist: 10,
    history: 10,
    search: 30,
    browse: 24 * 60,
  },
  entries: {}, // key -> { data, time }
  states: {}, // key -> where the screen was (focus), with its data

  get: function (key) {
    var entry = screenCache.entries[key];
    var ttl = (screenCache.minutes[key] || 10) * 60000;
    if (!entry || Date.now() - entry.time > ttl) {
      screenCache.invalidate(key);
      return null;
    }
    return entry.data;
  },

  set: function (key, data) {
    screenCache.entries[key] = { data: data, time: Date.now() };
  },

  // New data for a key that keeps the age of the one it replaces (a screen
  // saving its state must not make old data look fresh).
  update: function (key, data) {
    var entry = screenCache.entries[key];
    screenCache.entries[key] = { data: data, time: entry ? entry.time : Date.now() };
  },

  // Where the screen was, kept only while its data is.
  saveState: function (key, state) {
    if (screenCache.entries[key]) {
      screenCache.states[key] = state;
    }
  },

  state: function (key) {
    return screenCache.entries[key] ? screenCache.states[key] || null : null;
  },

  invalidate: function () {
    for (var i = 0; i < arguments.length; i++) {
      delete screenCache.entries[arguments[i]];
      delete screenCache.states[arguments[i]];
    }
  },

  clear: function () {
    screenCache.entries = {};
    screenCache.states = {};
  },
};
