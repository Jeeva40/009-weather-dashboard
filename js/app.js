// app.js — application entry point. Wires DOM events to the weather/ui/storage
// modules and owns the small piece of runtime state the UI needs to re-render
// without refetching (chosen units, the last-loaded weather payload, etc).

import * as weather from './weather.js';
import * as ui from './ui.js';
import * as storage from './storage.js';
import { debounce, getCurrentPosition } from './helpers.js';

const DEFAULT_CITY = 'London';
const AUTO_REFRESH_MS = 10 * 60 * 1000; // 10 minutes
const SEARCH_DEBOUNCE_MS = 600;

// ---- Runtime state -----------------------------------------------------------
const state = {
  unit: storage.getTempUnit(),
  windUnit: storage.getWindUnit(),
  currentWeather: null, // last normalized payload (metric), re-rendered on unit change
  lastLoad: null, // { type: 'city', name } | { type: 'coords', lat, lon } — for refresh/retry
  abortController: null,
};

// ---- DOM references used only for event wiring -------------------------------
const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const currentLocationBtn = document.getElementById('current-location-btn');
const voiceSearchBtn = document.getElementById('voice-search-btn');
const settingsBtn = document.getElementById('settings-btn');
const settingsCloseBtn = document.getElementById('settings-close-btn');
const settingsOverlay = document.getElementById('settings-modal-overlay');
const darkModeToggle = document.getElementById('dark-mode-toggle');
const unitCelsius = document.getElementById('unit-celsius');
const unitFahrenheit = document.getElementById('unit-fahrenheit');
const unitKmh = document.getElementById('unit-kmh');
const unitMph = document.getElementById('unit-mph');
const notificationsToggle = document.getElementById('notifications-toggle');
const clearHistoryBtn = document.getElementById('clear-history-btn');

/** Re-renders every data-driven part of the UI from the cached weather payload. */
function renderAll() {
  if (!state.currentWeather) return;
  const { location, hourly, daily } = state.currentWeather;
  ui.renderCurrentWeather(state.currentWeather, state.unit, state.windUnit);
  ui.renderHourlyForecast(hourly, state.unit, location.timezoneOffset);
  ui.renderDailyForecast(daily, state.unit, location.timezoneOffset);
  ui.updateCharts(hourly, state.unit, state.windUnit, location.timezoneOffset);
}

/** Re-renders the recent-searches chip list, wiring select/remove callbacks. */
function renderRecent() {
  ui.renderRecentSearches(storage.getRecentSearches(), {
    onSelect: (entry) => loadCoords(entry.lat, entry.lon),
    onRemove: (index) => {
      storage.removeRecentSearch(index);
      renderRecent();
    },
  });
}

/**
 * Cancels any in-flight weather request and returns the AbortSignal for the
 * next one, so a fast second search always wins over a slow first one.
 */
function beginRequest() {
  if (state.abortController) state.abortController.abort();
  const controller = new AbortController();
  state.abortController = controller;
  return controller.signal;
}

/** Shared success path for both city and coordinate lookups: cache, render, persist. */
function onWeatherLoaded(data, silent) {
  state.currentWeather = data;
  renderAll();

  storage.addRecentSearch({
    name: data.location.name,
    country: data.location.country,
    lat: data.location.lat,
    lon: data.location.lon,
  });
  renderRecent();
  storage.saveLastLocation({ lat: data.location.lat, lon: data.location.lon, name: data.location.name });

  if (!silent) {
    ui.showToast({ message: `Showing weather for ${data.location.name}.`, type: 'success', duration: 3000 });
  }
}

/**
 * Translates a caught error into a toast. Aborted requests (superseded by a
 * newer search) are ignored entirely. In `silent` mode (used by the debounced
 * auto-search and background refreshes) NOT_FOUND errors are suppressed too,
 * so partial typing doesn't spam the user with false negatives.
 */
function handleFetchError(error, { silent = false, retry = null } = {}) {
  if (error?.name === 'AbortError') return;

  console.error('[weather]', error);
  if (silent && error.code === 'NOT_FOUND') return;

  const message = error.message || 'Something went wrong. Please try again.';
  ui.showToast({ message, type: 'error', onRetry: retry, duration: retry ? 8000 : 5000 });
}

/** Fetches and renders weather for a searched city name. */
async function loadCity(cityName, { silent = false } = {}) {
  if (!cityName || !cityName.trim()) return;
  const trimmed = cityName.trim();
  const signal = beginRequest();
  ui.setLoading(true);

  try {
    const data = await weather.getWeatherByCity(trimmed, signal);
    state.lastLoad = { type: 'city', name: trimmed };
    onWeatherLoaded(data, silent);
  } catch (error) {
    handleFetchError(error, { silent, retry: () => loadCity(trimmed, { silent }) });
  } finally {
    ui.setLoading(false);
  }
}

/** Fetches and renders weather for a coordinate pair (GPS or a saved recent search). */
async function loadCoords(lat, lon, { silent = false } = {}) {
  const signal = beginRequest();
  ui.setLoading(true);

  try {
    const data = await weather.getWeatherByCoords(lat, lon, signal);
    state.lastLoad = { type: 'coords', lat, lon };
    onWeatherLoaded(data, silent);
  } catch (error) {
    handleFetchError(error, { silent, retry: () => loadCoords(lat, lon, { silent }) });
  } finally {
    ui.setLoading(false);
  }
}

/** Silently reloads whatever location is currently displayed (auto-refresh / back-online). */
function refreshCurrent() {
  if (!state.lastLoad) return;
  if (state.lastLoad.type === 'city') loadCity(state.lastLoad.name, { silent: true });
  else loadCoords(state.lastLoad.lat, state.lastLoad.lon, { silent: true });
}

// ---- Search --------------------------------------------------------------------

/** Handles explicit search submission (Enter key or the Search button). */
function handleSearchSubmit(event) {
  event.preventDefault();
  loadCity(searchInput.value);
}

/** Debounced "search as you pause typing"; errors are suppressed (see handleFetchError). */
const debouncedSearch = debounce((value) => {
  if (value.trim().length >= 2) loadCity(value, { silent: true });
}, SEARCH_DEBOUNCE_MS);

/** Escape clears the search input (or closes the settings modal if it's open). */
function handleGlobalKeydown(event) {
  if (event.key !== 'Escape') return;
  if (ui.isSettingsModalOpen()) {
    ui.closeSettingsModal();
  } else if (document.activeElement === searchInput) {
    searchInput.value = '';
    searchInput.blur();
  }
}

// ---- Current location (GPS) -----------------------------------------------------

/** Requests the browser's geolocation and loads weather for those coordinates. */
async function handleCurrentLocationClick() {
  currentLocationBtn.disabled = true;
  try {
    const { lat, lon } = await getCurrentPosition();
    await loadCoords(lat, lon);
  } catch (error) {
    const message = error.code === 1
      ? 'Location permission denied. Enable it in your browser settings to use this feature.'
      : 'Could not determine your location. Please try again.';
    ui.showToast({ message, type: 'error' });
  } finally {
    currentLocationBtn.disabled = false;
  }
}

// ---- Voice search (Web Speech API) -----------------------------------------------

/** Enables the voice-search button and wires it up, if the browser supports Web Speech. */
function setupVoiceSearch() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceSearchBtn.title = 'Voice search is not supported in this browser';
    return;
  }

  voiceSearchBtn.disabled = false;
  voiceSearchBtn.title = 'Search by voice';

  const recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.addEventListener('start', () => voiceSearchBtn.classList.add('is-listening'));
  recognition.addEventListener('end', () => voiceSearchBtn.classList.remove('is-listening'));
  recognition.addEventListener('result', (event) => {
    const transcript = event.results[0][0].transcript;
    searchInput.value = transcript;
    loadCity(transcript);
  });
  recognition.addEventListener('error', (event) => {
    if (event.error === 'not-allowed') {
      ui.showToast({ message: 'Microphone access denied.', type: 'error' });
    } else if (event.error !== 'no-speech') {
      ui.showToast({ message: 'Voice search failed. Please try again.', type: 'error' });
    }
  });

  voiceSearchBtn.addEventListener('click', () => {
    try {
      recognition.start();
    } catch {
      // start() throws if recognition is already running — a redundant click is a no-op
    }
  });
}

// ---- Settings modal ---------------------------------------------------------------

/** Toggles dark mode and persists the choice. */
function handleThemeToggle(event) {
  const theme = event.target.checked ? 'dark' : 'light';
  storage.saveTheme(theme);
  ui.applyThemeToDOM(theme);
}

/** Switches the temperature unit and re-renders from cached data (no refetch needed). */
function handleTempUnitChange(event) {
  state.unit = event.target.value;
  storage.saveTempUnit(state.unit);
  renderAll();
}

/** Switches the wind-speed unit and re-renders from cached data (no refetch needed). */
function handleWindUnitChange(event) {
  state.windUnit = event.target.value;
  storage.saveWindUnit(state.windUnit);
  renderAll();
}

/** Persists the notifications preference and requests browser permission if turned on. */
function handleNotificationsToggle(event) {
  const enabled = event.target.checked;
  storage.saveNotificationsPref(enabled);
  if (enabled && 'Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
}

// ---- Connectivity -------------------------------------------------------------------

/** Reacts to the browser going online/offline, keeping the banner and data in sync. */
function setupConnectivity() {
  window.addEventListener('offline', () => {
    ui.setOfflineBannerVisible(true);
    ui.showToast({ message: "You're offline. Showing the last saved data.", type: 'error', duration: 4000 });
  });
  window.addEventListener('online', () => {
    ui.setOfflineBannerVisible(false);
    ui.showToast({ message: 'Back online — refreshing weather data.', type: 'success', duration: 3000 });
    refreshCurrent();
  });
  ui.setOfflineBannerVisible(!navigator.onLine);
}

// ---- Auto refresh ---------------------------------------------------------------------

/** Silently refreshes the currently displayed location every 10 minutes. */
function setupAutoRefresh() {
  setInterval(() => {
    if (navigator.onLine) refreshCurrent();
  }, AUTO_REFRESH_MS);
}

// ---- Event wiring -----------------------------------------------------------------------

/** Attaches all DOM event listeners exactly once. */
function bindEvents() {
  searchForm.addEventListener('submit', handleSearchSubmit);
  searchInput.addEventListener('input', (event) => debouncedSearch(event.target.value));
  document.addEventListener('keydown', handleGlobalKeydown);

  currentLocationBtn.addEventListener('click', handleCurrentLocationClick);

  settingsBtn.addEventListener('click', ui.openSettingsModal);
  settingsCloseBtn.addEventListener('click', ui.closeSettingsModal);
  settingsOverlay.addEventListener('click', (event) => {
    if (event.target === settingsOverlay) ui.closeSettingsModal();
  });

  darkModeToggle.addEventListener('change', handleThemeToggle);
  unitCelsius.addEventListener('change', handleTempUnitChange);
  unitFahrenheit.addEventListener('change', handleTempUnitChange);
  unitKmh.addEventListener('change', handleWindUnitChange);
  unitMph.addEventListener('change', handleWindUnitChange);
  notificationsToggle.addEventListener('change', handleNotificationsToggle);

  clearHistoryBtn.addEventListener('click', () => {
    storage.clearRecentSearches();
    renderRecent();
  });
}

/** Determines the initial view: last-viewed location, else GPS, else a default city. */
async function loadInitialWeather() {
  const last = storage.getLastLocation();
  if (last) {
    await loadCoords(last.lat, last.lon, { silent: true });
    return;
  }
  try {
    const { lat, lon } = await getCurrentPosition({ timeout: 8000 });
    await loadCoords(lat, lon, { silent: true });
  } catch {
    await loadCity(DEFAULT_CITY, { silent: true });
  }
}

/** Application entry point. */
async function init() {
  const initialTheme = storage.getTheme() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  ui.applyThemeToDOM(initialTheme);
  ui.applyUnitToggles(state.unit, state.windUnit);
  ui.applyNotificationsToggle(storage.getNotificationsPref());
  ui.initClock();
  ui.renderForecastSkeletons();
  renderRecent();

  bindEvents();
  setupVoiceSearch();
  setupConnectivity();
  setupAutoRefresh();

  await loadInitialWeather();
}

document.addEventListener('DOMContentLoaded', init);
