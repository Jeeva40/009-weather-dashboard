/* =============================================================================
   script.js — Weather Dashboard
   Project: 009-weather-dashboard

   Single, non-module vanilla JS file (loaded at the end of <body> as a plain
   <script src="script.js">). Binds to the existing index.html/style.css as-is
   — every id/class referenced below already exists in the markup; nothing
   here was invented or renamed.

   Data source: Open-Meteo (https://open-meteo.com) — no API key required.
     - Geocoding:        https://geocoding-api.open-meteo.com/v1/search
     - Forecast:         https://api.open-meteo.com/v1/forecast
     - Air quality:      https://air-quality-api.open-meteo.com/v1/air-quality
     - Reverse geocoding: Open-Meteo has no reverse-geocoding endpoint (its
       /v1/reverse route 404s), so "current location" name lookup uses the
       free, key-less BigDataCloud reverse-geocode-client API instead.
   ============================================================================= */

/* =============================================================================
   CONFIG
   ============================================================================= */

const GEOCODING_BASE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_BASE_URL = "https://api.open-meteo.com/v1/forecast";
const AIR_QUALITY_BASE_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const REVERSE_GEOCODE_BASE_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client";

const DEFAULT_CITY = "London";
const MAX_RECENT_SEARCHES = 8;
const TOAST_DURATION_MS = 4000;

const STORAGE_KEYS = {
  RECENT_SEARCHES: "wd_recent_searches",
  THEME: "wd_theme",
  TEMP_UNIT: "wd_temp_unit",
  WIND_UNIT: "wd_wind_unit",
  NOTIFICATIONS: "wd_notifications",
  LAST_LOCATION: "wd_last_location",
};

/* =============================================================================
   DOM CACHE
   ============================================================================= */

const el = {
  // Header
  currentDate: document.getElementById("current-date"),
  currentTime: document.getElementById("current-time"),
  currentYear: document.getElementById("current-year"),
  settingsBtn: document.getElementById("settings-btn"),

  // Search
  searchForm: document.getElementById("search-form"),
  searchInput: document.getElementById("search-input"),
  searchBtn: document.getElementById("search-btn"),
  currentLocationBtn: document.getElementById("current-location-btn"),

  // Recent searches
  recentSearchesList: document.getElementById("recent-searches-list"),
  clearHistoryBtn: document.getElementById("clear-history-btn"),

  // Weather card
  weatherCard: document.getElementById("weather-card"),
  weatherLoading: document.getElementById("weather-loading"),
  weatherFx: document.getElementById("weather-fx"),
  weatherIcon: document.getElementById("weather-icon"),
  currentCity: document.getElementById("current-city"),
  currentCountry: document.getElementById("current-country"),
  currentTempValue: document.getElementById("current-temp-value"),
  currentTempUnit: document.getElementById("current-temp-unit"),
  feelsLikeValue: document.getElementById("feels-like-value"),
  feelsLikeUnit: document.getElementById("feels-like-unit"),
  weatherDescription: document.getElementById("weather-description"),

  // Details grid
  humidityValue: document.getElementById("humidity-value"),
  windSpeedValue: document.getElementById("wind-speed-value"),
  pressureValue: document.getElementById("pressure-value"),
  visibilityValue: document.getElementById("visibility-value"),
  uvIndexValue: document.getElementById("uv-index-value"),
  sunriseValue: document.getElementById("sunrise-value"),
  sunsetValue: document.getElementById("sunset-value"),
  aqiValue: document.getElementById("aqi-value"),

  // Forecast / hourly
  forecastList: document.getElementById("forecast-list"),
  hourlyForecastList: document.getElementById("hourly-forecast-list"),

  // Charts
  temperatureChartCanvas: document.getElementById("temperature-chart"),
  humidityChartCanvas: document.getElementById("humidity-chart"),
  windSpeedChartCanvas: document.getElementById("wind-speed-chart"),

  // Map
  weatherMap: document.getElementById("weather-map"),

  // Settings modal
  settingsOverlay: document.getElementById("settings-modal-overlay"),
  settingsModal: document.getElementById("settings-modal"),
  settingsCloseBtn: document.getElementById("settings-close-btn"),
  darkModeToggle: document.getElementById("dark-mode-toggle"),
  unitCelsius: document.getElementById("unit-celsius"),
  unitFahrenheit: document.getElementById("unit-fahrenheit"),
  unitKmh: document.getElementById("unit-kmh"),
  unitMph: document.getElementById("unit-mph"),
  notificationsToggle: document.getElementById("notifications-toggle"),

  // Toast / offline
  toastContainer: document.getElementById("toast-container"),
  offlineBanner: document.getElementById("offline-banner"),
};

/* =============================================================================
   STATE
   ============================================================================= */

const state = {
  tempUnit: "celsius", // 'celsius' | 'fahrenheit' — sent straight to Open-Meteo's temperature_unit param
  windUnit: "kmh", // 'kmh' | 'mph' — sent straight to Open-Meteo's wind_speed_unit param
  lastLocation: null, // { name, country, lat, lon }
  lastForecast: null, // raw Open-Meteo forecast response, in the currently selected units
  lastAqi: null, // US AQI number, or null
  lastFocusedElement: null, // for restoring focus when the settings modal closes
  charts: { temperature: null, humidity: null, wind: null },
};

/* =============================================================================
   WEATHER CODE MAPPING (Open-Meteo WMO codes -> description + emoji)
   ============================================================================= */

const WEATHER_CODE_MAP = {
  0: { description: "Clear Sky", emoji: "☀️", night: "🌙" },
  1: { description: "Mainly Clear", emoji: "🌤️", night: "🌙" },
  2: { description: "Partly Cloudy", emoji: "⛅" },
  3: { description: "Overcast", emoji: "☁️" },
  45: { description: "Fog", emoji: "🌫️" },
  48: { description: "Depositing Fog", emoji: "🌫️" },
  51: { description: "Light Drizzle", emoji: "🌦️" },
  53: { description: "Moderate Drizzle", emoji: "🌦️" },
  55: { description: "Dense Drizzle", emoji: "🌧️" },
  56: { description: "Freezing Drizzle", emoji: "🌦️" },
  57: { description: "Dense Freezing Drizzle", emoji: "🌧️" },
  61: { description: "Light Rain", emoji: "🌦️" },
  63: { description: "Rain", emoji: "🌧️" },
  65: { description: "Heavy Rain", emoji: "🌧️" },
  66: { description: "Freezing Rain", emoji: "🌧️" },
  67: { description: "Heavy Freezing Rain", emoji: "🌧️" },
  71: { description: "Snow", emoji: "❄️" },
  73: { description: "Moderate Snow", emoji: "🌨️" },
  75: { description: "Heavy Snow", emoji: "❄️" },
  77: { description: "Snow Grains", emoji: "❄️" },
  80: { description: "Rain Showers", emoji: "🌦️" },
  81: { description: "Heavy Showers", emoji: "🌧️" },
  82: { description: "Violent Rain", emoji: "🌧️" },
  85: { description: "Slight Snow Showers", emoji: "🌨️" },
  86: { description: "Heavy Snow Showers", emoji: "❄️" },
  95: { description: "Thunderstorm", emoji: "⛈️" },
  96: { description: "Thunderstorm + Hail", emoji: "⛈️" },
  99: { description: "Severe Thunderstorm", emoji: "⛈️" },
};

// Looks up the description + emoji for a weather code, swapping in a night
// variant (if one exists) when isDay is 0. Falls back to a generic entry
// for any code not in the map.
function getWeatherInfo(code, isDay = 1) {
  const info = WEATHER_CODE_MAP[code] || { description: "Unknown", emoji: "🌡️" };
  if (isDay === 0 && info.night) {
    return { description: info.description, emoji: info.night };
  }
  return info;
}

// Maps a weather code to one of the CSS weather-fx categories (rain / snow /
// clouds / sun / lightning) defined in style.css, so the decorative
// background layer behind the weather icon can be toggled.
function mapCodeToFx(code) {
  if (code === 0 || code === 1) return "sun";
  if (code === 2 || code === 3 || code === 45 || code === 48) return "clouds";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "lightning";
  return "";
}

/* =============================================================================
   FORMATTING HELPERS
   ============================================================================= */

// Extracts a 12-hour "H:MM AM/PM" time from an Open-Meteo ISO string (e.g.
// "2024-07-13T14:30"). Open-Meteo returns these already shifted into the
// location's local time (via timezone=auto), so this is pure string parsing
// — no Date/timezone math needed or wanted.
function formatLocalTime(isoString) {
  if (!isoString) return "--:--";
  const timePart = isoString.split("T")[1];
  if (!timePart) return "--:--";
  let [hours, minutes] = timePart.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${hours}:${String(minutes).padStart(2, "0")} ${period}`;
}

// Extracts a compact hour label (e.g. "3 PM") from an Open-Meteo ISO string, for hourly cards/charts.
function formatHourLabel(isoString) {
  const timePart = isoString.split("T")[1];
  let [hours] = timePart.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${hours} ${period}`;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Formats a daily-forecast date ("YYYY-MM-DD") as "Today" for the first
// entry, else a short weekday name computed from the calendar date.
function formatDayLabel(dateString, index) {
  if (index === 0) return "Today";
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(year, month - 1, day); // local calendar date, no timezone ambiguity
  return WEEKDAY_NAMES[date.getDay()];
}

// Finds the index in an Open-Meteo hourly.time array at or after the
// current moment, so hourly cards/charts start from "now" instead of midnight.
function findCurrentHourIndex(hourlyTimes, currentTimeIso) {
  const index = hourlyTimes.findIndex((time) => time >= currentTimeIso);
  return index === -1 ? 0 : index;
}

// Maps a UV index value to its standard exposure-risk category.
function getUvLabel(uv) {
  if (uv < 3) return "Low";
  if (uv < 6) return "Moderate";
  if (uv < 8) return "High";
  if (uv < 11) return "Very High";
  return "Extreme";
}

// Maps a US AQI value to its standard EPA category label.
function getAqiLabel(aqi) {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for Sensitive Groups";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very Unhealthy";
  return "Hazardous";
}

// Formats visibility (given in meters) as km or miles, paired with the wind unit system.
function formatVisibility(meters) {
  if (meters === null || meters === undefined) return "--";
  const km = meters / 1000;
  if (state.windUnit === "mph") return `${(km * 0.621371).toFixed(1)} mi`;
  return `${km.toFixed(1)} km`;
}

// Reads a CSS custom property from :root, with a fallback if it's unset (e.g. before styles load).
function getCssVar(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

// Turns an emoji into an image an <img> element can display, by drawing the
// emoji onto a tiny inline SVG and using that as the image's src. Reused for
// #weather-icon, .forecast-icon, and .hourly-icon — Open-Meteo has no icon
// image URLs of its own, only numeric weather codes.
function setIconImage(imgEl, emoji, description) {
  if (!imgEl) return;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">` +
    `<text x="50%" y="50%" font-size="70" text-anchor="middle" dominant-baseline="central">${emoji}</text>` +
    `</svg>`;
  imgEl.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  imgEl.alt = description;
}

/* =============================================================================
   LOCAL STORAGE
   ============================================================================= */

// Reads and JSON-parses a key, returning `fallback` if missing or corrupt.
function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

// JSON-stringifies and writes a key. Fails silently (e.g. private-mode quota errors).
function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // localStorage unavailable — the app still works, just without persistence
  }
}

function loadRecentSearches() {
  return readJson(STORAGE_KEYS.RECENT_SEARCHES, []);
}

function saveRecentSearchesList(list) {
  writeJson(STORAGE_KEYS.RECENT_SEARCHES, list);
}

// Adds a location to the front of the recent-searches list, removing any
// existing entry for the same city first, then caps the list.
function addRecentSearch(entry) {
  const deduped = loadRecentSearches().filter(
    (item) => !(item.name.toLowerCase() === entry.name.toLowerCase() && item.country === entry.country)
  );
  deduped.unshift({ name: entry.name, country: entry.country, lat: entry.lat, lon: entry.lon });
  saveRecentSearchesList(deduped.slice(0, MAX_RECENT_SEARCHES));
}

// Removes a single recent-search entry by its position in the list, then re-renders.
function removeRecentSearch(index) {
  const list = loadRecentSearches();
  list.splice(index, 1);
  saveRecentSearchesList(list);
  renderRecentSearches();
}

// Clears the entire recent-searches history, then re-renders.
function clearRecentSearches() {
  saveRecentSearchesList([]);
  renderRecentSearches();
}

function loadTheme() {
  return readJson(STORAGE_KEYS.THEME, null);
}
function saveTheme(theme) {
  writeJson(STORAGE_KEYS.THEME, theme);
}
function loadTempUnit() {
  return readJson(STORAGE_KEYS.TEMP_UNIT, "celsius");
}
function saveTempUnit(unit) {
  writeJson(STORAGE_KEYS.TEMP_UNIT, unit);
}
function loadWindUnit() {
  return readJson(STORAGE_KEYS.WIND_UNIT, "kmh");
}
function saveWindUnit(unit) {
  writeJson(STORAGE_KEYS.WIND_UNIT, unit);
}
function loadNotificationsPref() {
  return readJson(STORAGE_KEYS.NOTIFICATIONS, false);
}
function saveNotificationsPref(enabled) {
  writeJson(STORAGE_KEYS.NOTIFICATIONS, enabled);
}
function loadLastLocation() {
  return readJson(STORAGE_KEYS.LAST_LOCATION, null);
}
function saveLastLocation(location) {
  writeJson(STORAGE_KEYS.LAST_LOCATION, location);
}

/* =============================================================================
   API
   ============================================================================= */

// Fetches JSON from a URL, throwing a plain Error for any non-ok response
// so every caller can handle failures the same way via try/catch.
async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }
  return response.json();
}

// Resolves a city name to its primary geocoded location. Returns null
// (rather than throwing) when Open-Meteo finds no matches, since that's a
// normal "not found" outcome, not a request failure.
async function geocodeCity(cityName) {
  const url = `${GEOCODING_BASE_URL}?name=${encodeURIComponent(cityName)}&count=1&language=en&format=json`;
  const data = await fetchJson(url);
  if (!data.results || data.results.length === 0) return null;
  const result = data.results[0];
  return { name: result.name, country: result.country || "", lat: result.latitude, lon: result.longitude };
}

// Resolves coordinates to a place name via BigDataCloud's free reverse-geocode
// API. Falls back to a generic "Current Location" label if the lookup fails,
// so a GPS search still works even if this enrichment call doesn't.
async function reverseGeocode(lat, lon) {
  try {
    const url = `${REVERSE_GEOCODE_BASE_URL}?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
    const data = await fetchJson(url);
    return {
      name: data.city || data.locality || data.principalSubdivision || "Current Location",
      country: data.countryName || "",
    };
  } catch {
    return { name: "Current Location", country: "" };
  }
}

// Builds the Open-Meteo forecast request URL for current + hourly + daily data,
// requesting values directly in the currently selected temperature/wind units.
function buildForecastUrl(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,pressure_msl,is_day",
    hourly: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,precipitation_probability,visibility,uv_index,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset",
    timezone: "auto",
    forecast_days: "7",
    temperature_unit: state.tempUnit,
    wind_speed_unit: state.windUnit,
  });
  return `${FORECAST_BASE_URL}?${params.toString()}`;
}

// Fetches the forecast for a coordinate pair.
async function fetchForecast(lat, lon) {
  return fetchJson(buildForecastUrl(lat, lon));
}

// Fetches the current US Air Quality Index for a coordinate pair.
async function fetchAirQuality(lat, lon) {
  const url = `${AIR_QUALITY_BASE_URL}?latitude=${lat}&longitude=${lon}&current=us_aqi`;
  return fetchJson(url);
}

// Promise wrapper around navigator.geolocation.getCurrentPosition, resolving to plain {lat, lon}.
function getCurrentPositionAsync(options = { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Geolocation is not supported by this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lon: position.coords.longitude }),
      reject,
      options
    );
  });
}

/* =============================================================================
   RENDERING — CURRENT WEATHER
   ============================================================================= */

// Applies a weather code to the decorative rain/snow/clouds/sun/lightning layer.
function updateWeatherFx(code) {
  if (!el.weatherFx) return;
  const fx = mapCodeToFx(code);
  el.weatherFx.className = fx ? `weather-fx weather-fx--${fx}` : "weather-fx";
}

// Renders the current-conditions weather card, including the details grid.
function renderCurrentWeather(location, forecast, aqi) {
  const current = forecast.current;
  const info = getWeatherInfo(current.weather_code, current.is_day);
  const hourIndex = findCurrentHourIndex(forecast.hourly.time, current.time);
  const visibilityMeters = forecast.hourly.visibility ? forecast.hourly.visibility[hourIndex] : null;
  const uvIndex = forecast.hourly.uv_index ? forecast.hourly.uv_index[hourIndex] : null;
  const unitSymbol = state.tempUnit === "fahrenheit" ? "°F" : "°C";

  if (el.currentCity) el.currentCity.textContent = location.name;
  if (el.currentCountry) el.currentCountry.textContent = location.country || "--";
  setIconImage(el.weatherIcon, info.emoji, info.description);

  if (el.currentTempValue) el.currentTempValue.textContent = Math.round(current.temperature_2m);
  if (el.currentTempUnit) el.currentTempUnit.textContent = unitSymbol;
  if (el.feelsLikeValue) el.feelsLikeValue.textContent = Math.round(current.apparent_temperature);
  if (el.feelsLikeUnit) el.feelsLikeUnit.textContent = unitSymbol;
  if (el.weatherDescription) el.weatherDescription.textContent = info.description;

  if (el.humidityValue) el.humidityValue.textContent = `${Math.round(current.relative_humidity_2m)}%`;
  if (el.windSpeedValue) {
    el.windSpeedValue.textContent = `${Math.round(current.wind_speed_10m)} ${state.windUnit === "mph" ? "mph" : "km/h"}`;
  }
  if (el.pressureValue) el.pressureValue.textContent = `${Math.round(current.pressure_msl)} hPa`;
  if (el.visibilityValue) el.visibilityValue.textContent = formatVisibility(visibilityMeters);
  if (el.uvIndexValue) {
    el.uvIndexValue.textContent = uvIndex !== null && uvIndex !== undefined ? `${Math.round(uvIndex)} (${getUvLabel(uvIndex)})` : "--";
  }
  if (el.sunriseValue) el.sunriseValue.textContent = formatLocalTime(forecast.daily.sunrise[0]);
  if (el.sunsetValue) el.sunsetValue.textContent = formatLocalTime(forecast.daily.sunset[0]);
  if (el.aqiValue) el.aqiValue.textContent = aqi !== null && aqi !== undefined ? `${aqi} · ${getAqiLabel(aqi)}` : "N/A";

  updateWeatherFx(current.weather_code);
}

/* =============================================================================
   RENDERING — FORECASTS
   ============================================================================= */

// Renders the 7-day forecast list, replacing the placeholder <li> entirely.
function renderForecast(forecast) {
  if (!el.forecastList) return;
  el.forecastList.innerHTML = "";

  const dayCount = forecast.daily.time.length;
  for (let i = 0; i < dayCount; i += 1) {
    const info = getWeatherInfo(forecast.daily.weather_code[i]);

    const li = document.createElement("li");
    li.className = "forecast-day-card";
    li.dataset.dayIndex = String(i);

    const dateEl = document.createElement("p");
    dateEl.className = "forecast-date";
    dateEl.textContent = formatDayLabel(forecast.daily.time[i], i);

    const iconEl = document.createElement("img");
    iconEl.className = "forecast-icon";
    iconEl.width = 48;
    iconEl.height = 48;
    setIconImage(iconEl, info.emoji, info.description);

    const conditionEl = document.createElement("p");
    conditionEl.className = "forecast-condition";
    conditionEl.textContent = info.description;

    const tempsEl = document.createElement("p");
    tempsEl.className = "forecast-temps";
    const highEl = document.createElement("span");
    highEl.className = "forecast-temp-high";
    highEl.textContent = `${Math.round(forecast.daily.temperature_2m_max[i])}°`;
    const lowEl = document.createElement("span");
    lowEl.className = "forecast-temp-low";
    lowEl.textContent = `${Math.round(forecast.daily.temperature_2m_min[i])}°`;
    tempsEl.append(highEl, lowEl);

    li.append(dateEl, iconEl, conditionEl, tempsEl);
    el.forecastList.appendChild(li);
  }
}

// Renders the next ~24 hours of hourly forecast cards, starting from the current hour.
function renderHourlyForecast(forecast) {
  if (!el.hourlyForecastList) return;
  el.hourlyForecastList.innerHTML = "";

  const startIndex = findCurrentHourIndex(forecast.hourly.time, forecast.current.time);
  const endIndex = Math.min(startIndex + 24, forecast.hourly.time.length);

  for (let i = startIndex; i < endIndex; i += 1) {
    const isDay = forecast.hourly.is_day ? forecast.hourly.is_day[i] : 1;
    const info = getWeatherInfo(forecast.hourly.weather_code[i], isDay);

    const li = document.createElement("li");
    li.className = "hourly-card";
    li.dataset.hourIndex = String(i - startIndex);

    const timeEl = document.createElement("p");
    timeEl.className = "hourly-time";
    timeEl.textContent = formatHourLabel(forecast.hourly.time[i]);

    const iconEl = document.createElement("img");
    iconEl.className = "hourly-icon";
    iconEl.width = 40;
    iconEl.height = 40;
    setIconImage(iconEl, info.emoji, info.description);

    const tempEl = document.createElement("p");
    tempEl.className = "hourly-temp";
    tempEl.textContent = `${Math.round(forecast.hourly.temperature_2m[i])}°`;

    const rainEl = document.createElement("p");
    rainEl.className = "hourly-rain-chance";
    const rainIcon = document.createElement("i");
    rainIcon.className = "fa-solid fa-umbrella";
    rainIcon.setAttribute("aria-hidden", "true");
    const pop = forecast.hourly.precipitation_probability ? forecast.hourly.precipitation_probability[i] : 0;
    rainEl.append(rainIcon, document.createTextNode(` ${Math.round(pop || 0)}%`));

    li.append(timeEl, iconEl, tempEl, rainEl);
    el.hourlyForecastList.appendChild(li);
  }
}

/* =============================================================================
   RENDERING — RECENT SEARCHES
   ============================================================================= */

// Renders the recent-searches chip list; clicking a chip re-fetches that
// city, and its remove button deletes just that entry.
function renderRecentSearches() {
  if (!el.recentSearchesList) return;
  const list = loadRecentSearches();
  el.recentSearchesList.innerHTML = "";
  if (el.clearHistoryBtn) el.clearHistoryBtn.hidden = list.length === 0;

  list.forEach((entry, index) => {
    const li = document.createElement("li");
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.setAttribute("aria-label", `Search weather for ${entry.name}`);

    const label = document.createElement("span");
    label.textContent = entry.country ? `${entry.name}, ${entry.country}` : entry.name;
    li.appendChild(label);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "recent-search-remove";
    removeBtn.setAttribute("aria-label", `Remove ${entry.name} from recent searches`);
    removeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    removeBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      removeRecentSearch(index);
    });
    li.appendChild(removeBtn);

    const select = () => {
      loadWeatherForLocation(entry).catch((error) => {
        console.error(error);
        showToast("Could not load weather for this city.", "error", { retry: select });
      });
    };
    li.addEventListener("click", select);
    li.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select();
      }
    });

    el.recentSearchesList.appendChild(li);
  });
}

/* =============================================================================
   RENDERING — MAP
   ============================================================================= */

// Replaces the "Map loading…" placeholder with an embedded OpenStreetMap
// view centered on the given location, once coordinates are known.
function renderMap(location) {
  if (!el.weatherMap) return;
  const delta = 0.15;
  const bbox = `${location.lon - delta},${location.lat - delta},${location.lon + delta},${location.lat + delta}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${location.lat},${location.lon}`;

  el.weatherMap.innerHTML = "";
  const iframe = document.createElement("iframe");
  iframe.src = src;
  iframe.title = `Map of ${location.name}`;
  iframe.loading = "lazy";
  iframe.style.cssText = "width:100%;height:100%;border:0;border-radius:inherit;";
  el.weatherMap.appendChild(iframe);
}

/* =============================================================================
   RENDERING — CHARTS (Chart.js)
   ============================================================================= */

// Builds a compact line-chart config, colored from the page's own CSS
// custom properties so charts adapt automatically to dark mode.
function buildChartConfig(label, labels, data, color) {
  return {
    type: "line",
    data: {
      labels,
      datasets: [{ label, data, borderColor: color, backgroundColor: `${color}26`, fill: true, tension: 0.4 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false } },
        y: { grid: { color: getCssVar("--border-soft", "rgba(128,128,128,0.15)") } },
      },
    },
  };
}

// Destroys any existing chart instances, so repeated renders (new search,
// unit toggle) don't leak or duplicate Chart.js instances on the same canvas.
function destroyCharts() {
  Object.keys(state.charts).forEach((key) => {
    if (state.charts[key]) {
      state.charts[key].destroy();
      state.charts[key] = null;
    }
  });
}

// Renders/updates the temperature, humidity, and wind charts from the next
// 12 hours of forecast data.
function renderCharts(forecast) {
  if (typeof window.Chart === "undefined") return; // Chart.js hasn't finished loading yet — skip gracefully

  const startIndex = findCurrentHourIndex(forecast.hourly.time, forecast.current.time);
  const endIndex = Math.min(startIndex + 12, forecast.hourly.time.length);

  const labels = [];
  const temps = [];
  const humidities = [];
  const winds = [];
  for (let i = startIndex; i < endIndex; i += 1) {
    labels.push(formatHourLabel(forecast.hourly.time[i]));
    temps.push(Math.round(forecast.hourly.temperature_2m[i]));
    humidities.push(Math.round(forecast.hourly.relative_humidity_2m[i]));
    winds.push(Math.round(forecast.hourly.wind_speed_10m[i]));
  }

  destroyCharts();

  const accent = getCssVar("--accent", "#0a84ff");
  const accent2 = getCssVar("--accent-2", "#5ac8fa");

  if (el.temperatureChartCanvas) {
    state.charts.temperature = new Chart(el.temperatureChartCanvas, buildChartConfig("Temperature", labels, temps, accent));
  }
  if (el.humidityChartCanvas) {
    state.charts.humidity = new Chart(el.humidityChartCanvas, buildChartConfig("Humidity", labels, humidities, accent2));
  }
  if (el.windSpeedChartCanvas) {
    state.charts.wind = new Chart(el.windSpeedChartCanvas, buildChartConfig("Wind Speed", labels, winds, "#64d2ff"));
  }
}

/* =============================================================================
   LOADING STATE
   ============================================================================= */

// Shows/hides the weather-card spinner overlay and a couple of text-skeleton
// placeholders while a fetch is in flight.
function showWeatherLoading(isLoading) {
  if (el.weatherLoading) el.weatherLoading.hidden = !isLoading;
  if (el.weatherCard) el.weatherCard.setAttribute("aria-busy", String(isLoading));
  [el.currentCity, el.currentCountry, el.currentTempValue, el.weatherDescription].forEach((node) => {
    if (node) node.classList.toggle("skeleton", isLoading);
  });
}

/* =============================================================================
   TOAST NOTIFICATIONS
   ============================================================================= */

const TOAST_ICONS = { success: "fa-circle-check", error: "fa-circle-exclamation", info: "fa-circle-info" };

/**
 * Shows a toast notification. `type` is 'success' | 'error' | 'info'.
 * `options.retry`, if given, renders a "Retry" button that re-runs the
 * failed request when clicked.
 */
function showToast(message, type = "info", { retry } = {}) {
  if (!el.toastContainer) return;

  const toastEl = document.createElement("div");
  toastEl.className = `toast toast--${type}`;
  toastEl.setAttribute("role", "alert");

  const icon = document.createElement("i");
  icon.className = `fa-solid ${TOAST_ICONS[type] || TOAST_ICONS.info} toast-icon`;
  icon.setAttribute("aria-hidden", "true");
  toastEl.appendChild(icon);

  const body = document.createElement("div");
  body.className = "toast-body";

  const messageEl = document.createElement("span");
  messageEl.className = "toast-message";
  messageEl.textContent = message;
  body.appendChild(messageEl);

  if (retry) {
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "toast-retry";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", () => {
      dismissToast(toastEl);
      retry();
    });
    body.appendChild(retryBtn);
  }
  toastEl.appendChild(body);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
  closeBtn.addEventListener("click", () => dismissToast(toastEl));
  toastEl.appendChild(closeBtn);

  el.toastContainer.appendChild(toastEl);
  setTimeout(() => dismissToast(toastEl), TOAST_DURATION_MS);
}

// Fades a toast out and removes it from the DOM once its exit animation finishes.
function dismissToast(toastEl) {
  if (!toastEl.isConnected) return;
  toastEl.classList.add("is-leaving");
  toastEl.addEventListener("animationend", () => toastEl.remove(), { once: true });
  setTimeout(() => toastEl.remove(), 500); // fallback in case the animation never fires
}

/* =============================================================================
   OFFLINE DETECTION
   ============================================================================= */

// Shows/hides the offline banner to match the browser's current connectivity.
function updateOfflineBanner() {
  if (el.offlineBanner) el.offlineBanner.hidden = navigator.onLine;
}

// Wires up online/offline listeners: toggles the banner, notifies via toast,
// and re-fetches the last-viewed location once the connection comes back.
function initOfflineDetection() {
  updateOfflineBanner();
  window.addEventListener("offline", () => {
    updateOfflineBanner();
    showToast("You're offline. Some features may not work.", "error");
  });
  window.addEventListener("online", () => {
    updateOfflineBanner();
    showToast("Back online — refreshing weather data.", "success");
    if (state.lastLocation) {
      loadWeatherForLocation(state.lastLocation, { silent: true, addToHistory: false }).catch(() => {});
    }
  });
}

/* =============================================================================
   CORE WEATHER-LOADING FLOW
   ============================================================================= */

/**
 * Fetches the forecast + air quality for a location and renders everything:
 * current conditions, 7-day forecast, hourly cards, charts, and the map.
 * Shared by city search, GPS lookup, recent-search clicks, unit toggles, and
 * the offline "back online" refresh, so there's a single render path.
 */
async function loadWeatherForLocation(location, { silent = false, addToHistory = true } = {}) {
  const [forecast, airQuality] = await Promise.all([
    fetchForecast(location.lat, location.lon),
    // Air quality is a nice-to-have enrichment — don't fail the whole load if only it errors.
    fetchAirQuality(location.lat, location.lon).catch(() => null),
  ]);

  state.lastLocation = location;
  state.lastForecast = forecast;
  state.lastAqi = airQuality ? airQuality.current.us_aqi : null;

  renderCurrentWeather(location, forecast, state.lastAqi);
  renderForecast(forecast);
  renderHourlyForecast(forecast);
  renderCharts(forecast);
  renderMap(location);

  if (addToHistory) {
    addRecentSearch(location);
    renderRecentSearches();
  }
  saveLastLocation(location);

  if (!silent) showToast(`Showing weather for ${location.name}.`, "success");
}

// Geocodes a city name and loads its weather. Handles "no results" as a
// toast (not an exception) and disables the search button while in flight.
async function searchCity(rawCityName) {
  const cityName = (rawCityName || "").trim();
  if (!cityName) {
    showToast("Please enter a city name.", "error");
    return;
  }

  if (el.searchBtn) el.searchBtn.disabled = true;
  showWeatherLoading(true);
  try {
    const location = await geocodeCity(cityName);
    if (!location) {
      showToast(`No results found for "${cityName}".`, "error");
      return;
    }
    await loadWeatherForLocation(location);
  } catch (error) {
    console.error(error);
    showToast("Something went wrong while fetching the weather.", "error", { retry: () => searchCity(cityName) });
  } finally {
    if (el.searchBtn) el.searchBtn.disabled = false;
    showWeatherLoading(false);
  }
}

// Gets the browser's geolocation, reverse-geocodes it to a place name, and loads its weather.
async function useCurrentLocation() {
  if (!("geolocation" in navigator)) {
    showToast("Geolocation is not supported by this browser.", "error");
    return;
  }

  if (el.currentLocationBtn) el.currentLocationBtn.disabled = true;
  showWeatherLoading(true);
  try {
    const { lat, lon } = await getCurrentPositionAsync();
    const place = await reverseGeocode(lat, lon);
    const location = { name: place.name, country: place.country, lat, lon };
    await loadWeatherForLocation(location, { silent: true });
    showToast(`📍 Location found: ${location.name}.`, "success");
  } catch (error) {
    console.error(error);
    if (error && error.code === 1) {
      showToast("Location permission denied. Enable it in your browser settings to use this feature.", "error");
    } else {
      showToast("Could not determine your location. Please try again.", "error", { retry: useCurrentLocation });
    }
  } finally {
    if (el.currentLocationBtn) el.currentLocationBtn.disabled = false;
    showWeatherLoading(false);
  }
}

// Re-fetches weather for whatever location is currently displayed, using
// the newly selected units. Used by both unit toggles.
function refetchCurrentLocation() {
  if (!state.lastLocation) return;
  loadWeatherForLocation(state.lastLocation, { silent: true, addToHistory: false }).catch((error) => {
    console.error(error);
    showToast("Could not update units. Please try again.", "error", { retry: refetchCurrentLocation });
  });
}

/* =============================================================================
   EVENT HANDLERS — SEARCH
   ============================================================================= */

// Handles the search form submission (covers both the Search button and pressing Enter).
function handleSearchSubmit(event) {
  event.preventDefault();
  searchCity(el.searchInput ? el.searchInput.value : "");
}

/* =============================================================================
   EVENT HANDLERS — SETTINGS MODAL (with focus trap)
   ============================================================================= */

// Returns the currently visible, enabled focusable elements within a container.
function getFocusableElements(container) {
  return Array.from(
    container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
  ).filter((node) => !node.disabled && node.offsetParent !== null);
}

// Keeps Tab/Shift+Tab focus cycling within the settings modal, and closes it on Escape.
function handleSettingsKeydown(event) {
  if (event.key === "Escape") {
    closeSettingsModal();
    return;
  }
  if (event.key !== "Tab" || !el.settingsModal) return;
  const focusable = getFocusableElements(el.settingsModal);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

// Opens the settings modal, remembers what was focused, and moves focus inside it.
function openSettingsModal() {
  if (!el.settingsOverlay) return;
  state.lastFocusedElement = document.activeElement;
  el.settingsOverlay.hidden = false;
  const focusable = el.settingsModal ? getFocusableElements(el.settingsModal) : [];
  if (focusable.length) focusable[0].focus();
  document.addEventListener("keydown", handleSettingsKeydown);
}

// Closes the settings modal and restores focus to whatever opened it.
function closeSettingsModal() {
  if (!el.settingsOverlay) return;
  el.settingsOverlay.hidden = true;
  document.removeEventListener("keydown", handleSettingsKeydown);
  (state.lastFocusedElement || el.settingsBtn)?.focus();
}

/* =============================================================================
   EVENT HANDLERS — THEME & UNIT TOGGLES
   ============================================================================= */

// Applies a theme ('light' | 'dark') to <html> and syncs the settings toggle.
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  if (el.darkModeToggle) el.darkModeToggle.checked = theme === "dark";
}

// Toggles dark mode and persists the choice.
function handleDarkModeToggle() {
  const theme = el.darkModeToggle.checked ? "dark" : "light";
  applyTheme(theme);
  saveTheme(theme);
}

// Switches the temperature unit, persists it, and re-fetches so Open-Meteo
// returns values already converted (units are sent as request parameters).
function handleTempUnitChange(event) {
  state.tempUnit = event.target.value;
  saveTempUnit(state.tempUnit);
  refetchCurrentLocation();
}

// Switches the wind-speed unit, persists it, and re-fetches.
function handleWindUnitChange(event) {
  state.windUnit = event.target.value;
  saveWindUnit(state.windUnit);
  refetchCurrentLocation();
}

// Persists the notifications preference and requests permission if turned on.
function handleNotificationsToggle(event) {
  const enabled = event.target.checked;
  saveNotificationsPref(enabled);
  if (enabled && "Notification" in window && Notification.permission === "default") {
    Notification.requestPermission().catch(() => {});
  }
}

/* =============================================================================
   HEADER CLOCK
   ============================================================================= */

// Writes the current date/time into the header clock.
function updateClock() {
  const now = new Date();
  if (el.currentDate) {
    el.currentDate.textContent = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(now);
  }
  if (el.currentTime) {
    el.currentTime.textContent = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }).format(now);
  }
}

// Starts the live clock: an immediate paint, then a tick every second.
function initClock() {
  updateClock();
  setInterval(updateClock, 1000);
}

/* =============================================================================
   INITIALIZATION
   ============================================================================= */

// Attaches every DOM event listener exactly once.
function bindEvents() {
  if (el.searchForm) el.searchForm.addEventListener("submit", handleSearchSubmit);
  if (el.currentLocationBtn) el.currentLocationBtn.addEventListener("click", useCurrentLocation);
  if (el.clearHistoryBtn) el.clearHistoryBtn.addEventListener("click", clearRecentSearches);

  if (el.settingsBtn) el.settingsBtn.addEventListener("click", openSettingsModal);
  if (el.settingsCloseBtn) el.settingsCloseBtn.addEventListener("click", closeSettingsModal);
  if (el.settingsOverlay) {
    el.settingsOverlay.addEventListener("click", (event) => {
      if (event.target === el.settingsOverlay) closeSettingsModal();
    });
  }

  if (el.darkModeToggle) el.darkModeToggle.addEventListener("change", handleDarkModeToggle);
  if (el.unitCelsius) el.unitCelsius.addEventListener("change", handleTempUnitChange);
  if (el.unitFahrenheit) el.unitFahrenheit.addEventListener("change", handleTempUnitChange);
  if (el.unitKmh) el.unitKmh.addEventListener("change", handleWindUnitChange);
  if (el.unitMph) el.unitMph.addEventListener("change", handleWindUnitChange);
  if (el.notificationsToggle) el.notificationsToggle.addEventListener("change", handleNotificationsToggle);
}

// Falls back to the last-saved location (if any) or a hardcoded default city.
async function loadFallbackLocation() {
  const last = loadLastLocation();
  try {
    if (last) {
      await loadWeatherForLocation(last, { silent: true, addToHistory: false });
      return;
    }
    const location = await geocodeCity(DEFAULT_CITY);
    if (location) await loadWeatherForLocation(location, { silent: true });
  } catch (error) {
    console.error(error);
    showToast("Could not load the default weather data.", "error", { retry: loadFallbackLocation });
  }
}

// Tries geolocation first; falls back to the last-saved or default city if
// it's denied, unsupported, or times out.
async function loadInitialLocation() {
  if (!("geolocation" in navigator)) {
    await loadFallbackLocation();
    return;
  }
  showWeatherLoading(true);
  try {
    const { lat, lon } = await getCurrentPositionAsync();
    const place = await reverseGeocode(lat, lon);
    await loadWeatherForLocation({ name: place.name, country: place.country, lat, lon }, { silent: true });
  } catch {
    await loadFallbackLocation();
  } finally {
    showWeatherLoading(false);
  }
}

// Application entry point: restores saved settings, wires up every feature,
// then loads an initial location.
async function init() {
  state.tempUnit = loadTempUnit();
  state.windUnit = loadWindUnit();
  if (el.unitCelsius) el.unitCelsius.checked = state.tempUnit === "celsius";
  if (el.unitFahrenheit) el.unitFahrenheit.checked = state.tempUnit === "fahrenheit";
  if (el.unitKmh) el.unitKmh.checked = state.windUnit === "kmh";
  if (el.unitMph) el.unitMph.checked = state.windUnit === "mph";

  const storedTheme = loadTheme();
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(storedTheme || (prefersDark ? "dark" : "light"));

  if (el.notificationsToggle) el.notificationsToggle.checked = loadNotificationsPref();
  if (el.currentYear) el.currentYear.textContent = String(new Date().getFullYear());

  initClock();
  initOfflineDetection();
  renderRecentSearches();
  bindEvents();

  await loadInitialLocation();
}

document.addEventListener("DOMContentLoaded", init);
