// weather.js — OpenWeather API integration: geocoding, current/hourly/daily
// conditions, and air quality. Normalizes raw API responses into the flat
// shape the rest of the app (ui.js) renders. No DOM or localStorage access
// happens in this module.
//
// SETUP: paste your OpenWeather API key below. Current/hourly/daily/UV data
// comes from the One Call 3.0 endpoint, which requires the free "One Call by
// Call" subscription to be switched on for your API key (still free for the
// first 1,000 calls/day, but it's a separate opt-in from a plain API key):
// https://openweathermap.org/api/one-call-3

import { aqiToLabel } from './helpers.js';

const OPENWEATHER_API_KEY = 'YOUR_OPENWEATHER_API_KEY'; // <-- replace with your key

const GEO_URL = 'https://api.openweathermap.org/geo/1.0';
const ONECALL_URL = 'https://api.openweathermap.org/data/3.0/onecall';
const AIR_QUALITY_URL = 'https://api.openweathermap.org/data/2.5/air_pollution';

/** Structured error carrying a machine-readable `code` so the UI can branch on failure type. */
export class WeatherError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'WeatherError';
    this.code = code;
  }
}

/** Fetches JSON from `url`, translating network/HTTP failures into a WeatherError. */
async function fetchJson(url, signal) {
  let response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error; // superseded request — let the caller ignore it
    throw new WeatherError('NETWORK', 'Network error — check your connection and try again.');
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new WeatherError('API_KEY', 'Invalid or missing OpenWeather API key. Set OPENWEATHER_API_KEY in js/weather.js.');
    }
    if (response.status === 404) {
      throw new WeatherError('NOT_FOUND', 'Location not found. Check the spelling and try again.');
    }
    if (response.status === 429) {
      throw new WeatherError('RATE_LIMIT', 'Too many requests — please wait a moment and try again.');
    }
    throw new WeatherError('UNKNOWN', `Weather service error (${response.status}).`);
  }

  return response.json();
}

/** Resolves a city name to its primary geocoded location (name, country, lat/lon). */
async function geocodeCity(cityName, signal) {
  const url = `${GEO_URL}/direct?q=${encodeURIComponent(cityName)}&limit=1&appid=${OPENWEATHER_API_KEY}`;
  const results = await fetchJson(url, signal);
  if (!Array.isArray(results) || results.length === 0) {
    throw new WeatherError('NOT_FOUND', `"${cityName}" wasn't found. Check the spelling and try again.`);
  }
  const { name, country, state: region, lat, lon } = results[0];
  return { name, country, state: region, lat, lon };
}

/** Resolves coordinates (e.g. from GPS) back to a human-readable place name. */
async function reverseGeocodeCoords(lat, lon, signal) {
  const url = `${GEO_URL}/reverse?lat=${lat}&lon=${lon}&limit=1&appid=${OPENWEATHER_API_KEY}`;
  const results = await fetchJson(url, signal);
  if (!Array.isArray(results) || results.length === 0) {
    return { name: 'Current Location', country: '', state: '', lat, lon };
  }
  const { name, country, state: region } = results[0];
  return { name, country, state: region, lat, lon };
}

/** Fetches current + hourly + daily conditions (including UV, sunrise/sunset) in one call. */
async function fetchOneCall(lat, lon, signal) {
  const url = `${ONECALL_URL}?lat=${lat}&lon=${lon}&units=metric&exclude=minutely,alerts&appid=${OPENWEATHER_API_KEY}`;
  return fetchJson(url, signal);
}

/** Fetches the current Air Quality Index for a coordinate. */
async function fetchAirQuality(lat, lon, signal) {
  const url = `${AIR_QUALITY_URL}?lat=${lat}&lon=${lon}&appid=${OPENWEATHER_API_KEY}`;
  return fetchJson(url, signal);
}

/** Reshapes raw One Call + air quality responses into the app's internal data model. */
function normalizeWeatherData(oneCall, location, air) {
  const current = oneCall.current;
  const conditions = current.weather?.[0] ?? {};
  const aqiIndex = air?.list?.[0]?.main?.aqi ?? null;

  return {
    location: {
      name: location.name,
      country: location.country,
      state: location.state,
      lat: location.lat,
      lon: location.lon,
      timezoneOffset: oneCall.timezone_offset ?? 0,
    },
    current: {
      tempC: current.temp,
      feelsLikeC: current.feels_like,
      humidity: current.humidity,
      pressure: current.pressure,
      visibilityMeters: current.visibility,
      windSpeedMs: current.wind_speed,
      uvi: current.uvi,
      sunrise: current.sunrise,
      sunset: current.sunset,
      weatherId: conditions.id,
      icon: conditions.icon,
      description: conditions.description ?? '',
    },
    hourly: (oneCall.hourly ?? []).slice(0, 24).map((hour) => ({
      dt: hour.dt,
      tempC: hour.temp,
      humidity: hour.humidity,
      windSpeedMs: hour.wind_speed,
      pop: hour.pop,
      weatherId: hour.weather?.[0]?.id,
      icon: hour.weather?.[0]?.icon,
    })),
    daily: (oneCall.daily ?? []).slice(0, 7).map((day) => ({
      dt: day.dt,
      tempMaxC: day.temp?.max,
      tempMinC: day.temp?.min,
      weatherId: day.weather?.[0]?.id,
      icon: day.weather?.[0]?.icon,
      description: day.weather?.[0]?.description ?? '',
    })),
    aqi: {
      index: aqiIndex,
      label: aqiIndex != null ? aqiToLabel(aqiIndex) : 'N/A',
    },
  };
}

/** Full weather lookup for a searched city name. */
export async function getWeatherByCity(cityName, signal) {
  const location = await geocodeCity(cityName, signal);
  const [oneCall, air] = await Promise.all([
    fetchOneCall(location.lat, location.lon, signal),
    fetchAirQuality(location.lat, location.lon, signal),
  ]);
  return normalizeWeatherData(oneCall, location, air);
}

/** Full weather lookup for a coordinate pair (GPS or a saved recent search). */
export async function getWeatherByCoords(lat, lon, signal) {
  const [location, oneCall, air] = await Promise.all([
    reverseGeocodeCoords(lat, lon, signal),
    fetchOneCall(lat, lon, signal),
    fetchAirQuality(lat, lon, signal),
  ]);
  return normalizeWeatherData(oneCall, location, air);
}
