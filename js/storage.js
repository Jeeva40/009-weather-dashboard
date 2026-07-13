// storage.js — thin, fail-safe wrapper around localStorage. All reads/writes
// go through here so the rest of the app never touches localStorage or
// JSON.parse/stringify directly.

const KEYS = {
  RECENT_SEARCHES: 'wd_recent_searches',
  THEME: 'wd_theme',
  TEMP_UNIT: 'wd_temp_unit',
  WIND_UNIT: 'wd_wind_unit',
  NOTIFICATIONS: 'wd_notifications',
  LAST_LOCATION: 'wd_last_location',
};

const MAX_RECENT_SEARCHES = 8;

/** Reads and JSON-parses a key, returning `fallback` if missing or corrupt. */
function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** JSON-stringifies and writes a key. Fails silently (e.g. private-mode quota errors). */
function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage unavailable — the app still works, just without persistence
  }
}

/** Returns the saved recent-searches list, most recent first. */
export function getRecentSearches() {
  return readJson(KEYS.RECENT_SEARCHES, []);
}

/** Adds a search entry to the front of the recent-searches list, de-duplicated and capped. */
export function addRecentSearch(entry) {
  const deduped = getRecentSearches().filter(
    (item) => !(item.name.toLowerCase() === entry.name.toLowerCase() && item.country === entry.country)
  );
  deduped.unshift(entry);
  const trimmed = deduped.slice(0, MAX_RECENT_SEARCHES);
  writeJson(KEYS.RECENT_SEARCHES, trimmed);
  return trimmed;
}

/** Removes a single recent-search entry by its index in the list. */
export function removeRecentSearch(index) {
  const list = getRecentSearches();
  list.splice(index, 1);
  writeJson(KEYS.RECENT_SEARCHES, list);
  return list;
}

/** Clears the entire recent-searches history. */
export function clearRecentSearches() {
  writeJson(KEYS.RECENT_SEARCHES, []);
  return [];
}

/** Returns the saved theme ('light' | 'dark'), or null if the user hasn't chosen one. */
export function getTheme() {
  return readJson(KEYS.THEME, null);
}

/** Persists the user's theme choice. */
export function saveTheme(theme) {
  writeJson(KEYS.THEME, theme);
}

/** Returns the saved temperature unit, defaulting to Celsius. */
export function getTempUnit() {
  return readJson(KEYS.TEMP_UNIT, 'celsius');
}

/** Persists the user's temperature unit choice. */
export function saveTempUnit(unit) {
  writeJson(KEYS.TEMP_UNIT, unit);
}

/** Returns the saved wind speed unit, defaulting to km/h. */
export function getWindUnit() {
  return readJson(KEYS.WIND_UNIT, 'kmh');
}

/** Persists the user's wind speed unit choice. */
export function saveWindUnit(unit) {
  writeJson(KEYS.WIND_UNIT, unit);
}

/** Returns whether the user has opted into notifications (defaults to false). */
export function getNotificationsPref() {
  return readJson(KEYS.NOTIFICATIONS, false);
}

/** Persists the user's notifications preference. */
export function saveNotificationsPref(enabled) {
  writeJson(KEYS.NOTIFICATIONS, enabled);
}

/** Returns the last successfully viewed location ({lat, lon, name}), or null. */
export function getLastLocation() {
  return readJson(KEYS.LAST_LOCATION, null);
}

/** Persists the last successfully viewed location, used to restore state on reload. */
export function saveLastLocation(location) {
  writeJson(KEYS.LAST_LOCATION, location);
}
