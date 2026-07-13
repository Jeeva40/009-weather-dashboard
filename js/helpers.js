// helpers.js — small, stateless utility functions shared across modules.
// Nothing here touches the DOM, localStorage, or the network.

/** Converts a Celsius temperature to Fahrenheit. */
export function celsiusToFahrenheit(celsius) {
  return (celsius * 9) / 5 + 32;
}

/** Rounds a Celsius temperature for display, converting to °F when requested. */
export function formatTemperature(celsius, unit = 'celsius') {
  if (celsius === null || celsius === undefined || Number.isNaN(celsius)) return '--';
  const value = unit === 'fahrenheit' ? celsiusToFahrenheit(celsius) : celsius;
  return Math.round(value);
}

/** Returns the display symbol for a temperature unit. */
export function tempUnitSymbol(unit = 'celsius') {
  return unit === 'fahrenheit' ? '°F' : '°C';
}

/** Converts meters/second (OpenWeather's metric wind unit) to km/h. */
export function mpsToKmh(mps) {
  return mps * 3.6;
}

/** Converts meters/second to mph. */
export function mpsToMph(mps) {
  return mps * 2.23694;
}

/** Rounds a wind speed for display, converting between km/h and mph. */
export function formatWindSpeed(mps, unit = 'kmh') {
  if (mps === null || mps === undefined || Number.isNaN(mps)) return '--';
  const value = unit === 'mph' ? mpsToMph(mps) : mpsToKmh(mps);
  return Math.round(value);
}

/** Returns the display label for a wind speed unit. */
export function windUnitLabel(unit = 'kmh') {
  return unit === 'mph' ? 'mph' : 'km/h';
}

/** Converts kilometers to miles. */
export function kmToMiles(km) {
  return km * 0.621371;
}

/** Formats visibility (given in meters) as km or miles, matched to the wind unit system. */
export function formatVisibility(meters, windUnit = 'kmh') {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '--';
  const km = meters / 1000;
  const value = windUnit === 'mph' ? kmToMiles(km) : km;
  return value.toFixed(1);
}

/** Returns the display label for the visibility unit matching the wind unit system. */
export function visibilityUnitLabel(windUnit = 'kmh') {
  return windUnit === 'mph' ? 'mi' : 'km';
}

/**
 * Formats a Unix timestamp (seconds) as a 12-hour "H:MM AM/PM" string in a
 * city's local time, using OpenWeather's `timezone_offset` (seconds from UTC)
 * rather than the browser's own timezone.
 */
export function formatTime(unixSeconds, timezoneOffsetSeconds = 0) {
  if (unixSeconds === null || unixSeconds === undefined) return '--:--';
  const date = new Date((unixSeconds + timezoneOffsetSeconds) * 1000);
  let hours = date.getUTCHours();
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${period}`;
}

/** Formats a Unix timestamp as a compact hour label, e.g. "3 PM", for hourly cards/charts. */
export function formatHourLabel(unixSeconds, timezoneOffsetSeconds = 0) {
  const date = new Date((unixSeconds + timezoneOffsetSeconds) * 1000);
  let hours = date.getUTCHours();
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours} ${period}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Formats a daily-forecast date as "Today" for the first entry, else a short weekday name. */
export function formatDayLabel(unixSeconds, timezoneOffsetSeconds = 0, index = 0) {
  if (index === 0) return 'Today';
  const date = new Date((unixSeconds + timezoneOffsetSeconds) * 1000);
  return WEEKDAYS[date.getUTCDay()];
}

/** Formats the current moment as header clock strings, using the device's own locale/timezone. */
export function formatLiveClock(date = new Date()) {
  const dateStr = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const timeStr = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  return { dateStr, timeStr };
}

/** Capitalizes the first letter of a string (used for OpenWeather's lowercase descriptions). */
export function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/** Builds an OpenWeather icon image URL from an icon code (e.g. "10d"). */
export function getWeatherIconUrl(iconCode, size = '2x') {
  if (!iconCode) return '';
  return `https://openweathermap.org/img/wn/${iconCode}@${size}.png`;
}

/**
 * Maps an OpenWeather condition id to one of the CSS weather-fx categories
 * (rain / snow / clouds / sun / lightning) defined in style.css, so the
 * decorative background layer behind the weather icon can be toggled.
 */
export function mapConditionToFx(weatherId) {
  if (weatherId === null || weatherId === undefined) return '';
  if (weatherId >= 200 && weatherId < 300) return 'lightning';
  if (weatherId >= 300 && weatherId < 600) return 'rain';
  if (weatherId >= 600 && weatherId < 700) return 'snow';
  if (weatherId >= 700 && weatherId < 800) return 'clouds';
  if (weatherId === 800) return 'sun';
  if (weatherId > 800 && weatherId < 900) return 'clouds';
  return '';
}

const AQI_LABELS = { 1: 'Good', 2: 'Fair', 3: 'Moderate', 4: 'Poor', 5: 'Very Poor' };

/** Maps OpenWeather's 1–5 Air Quality Index to a human-readable label. */
export function aqiToLabel(aqiIndex) {
  return AQI_LABELS[aqiIndex] || 'Unknown';
}

/** Maps a UV index value to its standard exposure-risk category. */
export function uviToLabel(uvi) {
  if (uvi === null || uvi === undefined) return '';
  if (uvi < 3) return 'Low';
  if (uvi < 6) return 'Moderate';
  if (uvi < 8) return 'High';
  if (uvi < 11) return 'Very High';
  return 'Extreme';
}

/** Returns a debounced version of `fn` that waits `delay` ms of inactivity before running. */
export function debounce(fn, delay = 400) {
  let timerId;
  return (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), delay);
  };
}

/** Promise wrapper around the Geolocation API, resolving to plain {lat, lon}. */
export function getCurrentPosition(options = {}) {
  const settings = { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000, ...options };
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lon: position.coords.longitude }),
      (error) => reject(error),
      settings
    );
  });
}
