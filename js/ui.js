// ui.js — DOM rendering, Chart.js visualizations, toasts, and modal state.
// Pure presentation layer: functions here read/write the DOM from data that's
// already been fetched and normalized; no network or storage calls live here.

import {
  formatTemperature,
  tempUnitSymbol,
  formatWindSpeed,
  windUnitLabel,
  formatVisibility,
  visibilityUnitLabel,
  formatTime,
  formatHourLabel,
  formatDayLabel,
  formatLiveClock,
  capitalize,
  getWeatherIconUrl,
  mapConditionToFx,
  uviToLabel,
} from './helpers.js';

// ---- Cached DOM references (queried once at module load) -------------------
const dom = {
  currentDate: document.getElementById('current-date'),
  currentTime: document.getElementById('current-time'),

  weatherCard: document.getElementById('weather-card'),
  weatherLoading: document.getElementById('weather-loading'),

  currentCity: document.getElementById('current-city'),
  currentCountry: document.getElementById('current-country'),
  weatherIcon: document.getElementById('weather-icon'),
  weatherFx: document.getElementById('weather-fx'),
  currentTempValue: document.getElementById('current-temp-value'),
  currentTempUnit: document.getElementById('current-temp-unit'),
  feelsLikeValue: document.getElementById('feels-like-value'),
  feelsLikeUnit: document.getElementById('feels-like-unit'),
  weatherDescription: document.getElementById('weather-description'),

  humidityValue: document.getElementById('humidity-value'),
  windSpeedValue: document.getElementById('wind-speed-value'),
  pressureValue: document.getElementById('pressure-value'),
  visibilityValue: document.getElementById('visibility-value'),
  uvIndexValue: document.getElementById('uv-index-value'),
  sunriseValue: document.getElementById('sunrise-value'),
  sunsetValue: document.getElementById('sunset-value'),
  aqiValue: document.getElementById('aqi-value'),

  forecastList: document.getElementById('forecast-list'),
  hourlyList: document.getElementById('hourly-forecast-list'),

  recentList: document.getElementById('recent-searches-list'),
  clearHistoryBtn: document.getElementById('clear-history-btn'),

  settingsOverlay: document.getElementById('settings-modal-overlay'),
  settingsBtn: document.getElementById('settings-btn'),
  settingsCloseBtn: document.getElementById('settings-close-btn'),
  darkModeToggle: document.getElementById('dark-mode-toggle'),
  unitCelsius: document.getElementById('unit-celsius'),
  unitFahrenheit: document.getElementById('unit-fahrenheit'),
  unitKmh: document.getElementById('unit-kmh'),
  unitMph: document.getElementById('unit-mph'),
  notificationsToggle: document.getElementById('notifications-toggle'),

  toastContainer: document.getElementById('toast-container'),
  offlineBanner: document.getElementById('offline-banner'),

  temperatureCanvas: document.getElementById('temperature-chart'),
  humidityCanvas: document.getElementById('humidity-chart'),
  windCanvas: document.getElementById('wind-speed-chart'),
};

let charts = null; // lazily created { temperature, humidity, wind } Chart.js instances
let lastFocusedElement = null; // restores focus when the settings modal closes

/** Starts the header live clock, updating every second. Returns the interval id. */
export function initClock() {
  const tick = () => {
    const { dateStr, timeStr } = formatLiveClock(new Date());
    dom.currentDate.textContent = dateStr;
    dom.currentTime.textContent = timeStr;
  };
  tick();
  return setInterval(tick, 1000);
}

/** Shows/hides the weather-card loading overlay and marks the card aria-busy. */
export function setLoading(isLoading) {
  dom.weatherLoading.hidden = !isLoading;
  dom.weatherCard.setAttribute('aria-busy', String(isLoading));
}

/** Applies an OWM condition id to the decorative rain/snow/clouds/sun/lightning layer. */
function updateWeatherFx(weatherId) {
  const fx = mapConditionToFx(weatherId);
  dom.weatherFx.className = fx ? `weather-fx weather-fx--${fx}` : 'weather-fx';
}

/** Renders the current-conditions weather card from a normalized weather payload. */
export function renderCurrentWeather(data, unit, windUnit) {
  const { location, current, aqi } = data;

  dom.currentCity.textContent = location.name;
  dom.currentCountry.textContent = [location.state, location.country].filter(Boolean).join(', ');

  dom.weatherIcon.src = getWeatherIconUrl(current.icon);
  dom.weatherIcon.alt = current.description;
  updateWeatherFx(current.weatherId);

  dom.currentTempValue.textContent = formatTemperature(current.tempC, unit);
  dom.currentTempUnit.textContent = tempUnitSymbol(unit);
  dom.feelsLikeValue.textContent = formatTemperature(current.feelsLikeC, unit);
  dom.feelsLikeUnit.textContent = tempUnitSymbol(unit);
  dom.weatherDescription.textContent = capitalize(current.description);

  dom.humidityValue.textContent = `${current.humidity}%`;
  dom.windSpeedValue.textContent = `${formatWindSpeed(current.windSpeedMs, windUnit)} ${windUnitLabel(windUnit)}`;
  dom.pressureValue.textContent = `${current.pressure} hPa`;
  dom.visibilityValue.textContent = `${formatVisibility(current.visibilityMeters, windUnit)} ${visibilityUnitLabel(windUnit)}`;
  dom.uvIndexValue.textContent = current.uvi != null ? `${Math.round(current.uvi)} (${uviToLabel(current.uvi)})` : '--';
  dom.sunriseValue.textContent = formatTime(current.sunrise, location.timezoneOffset);
  dom.sunsetValue.textContent = formatTime(current.sunset, location.timezoneOffset);
  dom.aqiValue.textContent = aqi.index != null ? `${aqi.index} · ${aqi.label}` : 'N/A';
}

/** Fills a list with shimmering skeleton placeholders while data is loading. */
function renderSkeletonList(listEl, itemClass, count) {
  listEl.innerHTML = '';
  for (let i = 0; i < count; i += 1) {
    const li = document.createElement('li');
    li.className = `${itemClass} skeleton`;
    li.style.minHeight = '110px';
    listEl.appendChild(li);
  }
}

/** Shows skeleton placeholders in both forecast lists (used before the first fetch resolves). */
export function renderForecastSkeletons() {
  renderSkeletonList(dom.forecastList, 'forecast-day-card', 7);
  renderSkeletonList(dom.hourlyList, 'hourly-card', 8);
}

/** Renders the 7-day forecast list from normalized daily data. */
export function renderDailyForecast(daily, unit, timezoneOffset) {
  dom.forecastList.innerHTML = '';
  daily.forEach((day, index) => {
    const li = document.createElement('li');
    li.className = 'forecast-day-card';
    li.innerHTML = `
      <p class="forecast-date">${formatDayLabel(day.dt, timezoneOffset, index)}</p>
      <img class="forecast-icon" src="${getWeatherIconUrl(day.icon)}" alt="${capitalize(day.description)}" width="48" height="48">
      <p class="forecast-condition">${capitalize(day.description)}</p>
      <p class="forecast-temps">
        <span class="forecast-temp-high">${formatTemperature(day.tempMaxC, unit)}°</span>
        <span class="forecast-temp-low">${formatTemperature(day.tempMinC, unit)}°</span>
      </p>
    `;
    dom.forecastList.appendChild(li);
  });
}

/** Renders the horizontally-scrolling hourly forecast list. */
export function renderHourlyForecast(hourly, unit, timezoneOffset) {
  dom.hourlyList.innerHTML = '';
  hourly.forEach((hour) => {
    const li = document.createElement('li');
    li.className = 'hourly-card';
    li.innerHTML = `
      <p class="hourly-time">${formatHourLabel(hour.dt, timezoneOffset)}</p>
      <img class="hourly-icon" src="${getWeatherIconUrl(hour.icon)}" alt="" width="40" height="40">
      <p class="hourly-temp">${formatTemperature(hour.tempC, unit)}°</p>
      <p class="hourly-rain-chance"><i class="fa-solid fa-umbrella" aria-hidden="true"></i> ${Math.round((hour.pop ?? 0) * 100)}%</p>
    `;
    dom.hourlyList.appendChild(li);
  });
}

/** Renders the recent-searches chip list. `onSelect`/`onRemove` are wired in by app.js. */
export function renderRecentSearches(list, { onSelect, onRemove }) {
  dom.recentList.innerHTML = '';
  dom.clearHistoryBtn.hidden = list.length === 0;

  list.forEach((entry, index) => {
    const li = document.createElement('li');
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.setAttribute('aria-label', `Search weather for ${entry.name}`);

    const label = document.createElement('span');
    label.textContent = [entry.name, entry.country].filter(Boolean).join(', ');
    li.appendChild(label);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'recent-search-remove';
    removeBtn.setAttribute('aria-label', `Remove ${entry.name} from recent searches`);
    removeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    removeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      onRemove(index);
    });
    li.appendChild(removeBtn);

    const select = () => onSelect(entry);
    li.addEventListener('click', select);
    li.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select();
      }
    });

    dom.recentList.appendChild(li);
  });
}

/** Applies the active theme to <html> and syncs the settings toggle. */
export function applyThemeToDOM(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  dom.darkModeToggle.checked = theme === 'dark';
}

/** Syncs the temperature/wind unit radio inputs with the current state. */
export function applyUnitToggles(tempUnit, windUnit) {
  dom.unitCelsius.checked = tempUnit === 'celsius';
  dom.unitFahrenheit.checked = tempUnit === 'fahrenheit';
  dom.unitKmh.checked = windUnit === 'kmh';
  dom.unitMph.checked = windUnit === 'mph';
}

/** Syncs the notifications toggle with the stored preference. */
export function applyNotificationsToggle(enabled) {
  dom.notificationsToggle.checked = enabled;
}

/** Opens the settings modal and moves focus into it for accessibility. */
export function openSettingsModal() {
  lastFocusedElement = document.activeElement;
  dom.settingsOverlay.hidden = false;
  dom.settingsCloseBtn.focus();
}

/** Closes the settings modal and restores focus to whatever opened it. */
export function closeSettingsModal() {
  dom.settingsOverlay.hidden = true;
  (lastFocusedElement || dom.settingsBtn).focus();
}

/** Whether the settings modal is currently open. */
export function isSettingsModalOpen() {
  return !dom.settingsOverlay.hidden;
}

/** Shows/hides the sticky offline banner. */
export function setOfflineBannerVisible(isVisible) {
  dom.offlineBanner.hidden = !isVisible;
}

const TOAST_ICONS = {
  success: 'fa-circle-check',
  error: 'fa-circle-exclamation',
  info: 'fa-circle-info',
};

/**
 * Shows a toast notification.
 * @param {{message: string, type?: 'success'|'error'|'info', duration?: number, onRetry?: Function}} options
 *   `duration` is ms before auto-dismiss (0 disables it). `onRetry`, if given, renders a Retry button.
 */
export function showToast({ message, type = 'info', duration = 5000, onRetry = null }) {
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.setAttribute('role', 'alert');

  const icon = document.createElement('i');
  icon.className = `fa-solid ${TOAST_ICONS[type] || TOAST_ICONS.info} toast-icon`;
  icon.setAttribute('aria-hidden', 'true');
  toast.appendChild(icon);

  const body = document.createElement('div');
  body.className = 'toast-body';

  const messageEl = document.createElement('span');
  messageEl.className = 'toast-message';
  messageEl.textContent = message;
  body.appendChild(messageEl);

  if (onRetry) {
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'toast-retry';
    retryBtn.textContent = 'Retry';
    retryBtn.addEventListener('click', () => {
      dismissToast(toast);
      onRetry();
    });
    body.appendChild(retryBtn);
  }
  toast.appendChild(body);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
  closeBtn.addEventListener('click', () => dismissToast(toast));
  toast.appendChild(closeBtn);

  dom.toastContainer.appendChild(toast);

  if (duration > 0) {
    setTimeout(() => dismissToast(toast), duration);
  }
}

/** Fades a toast out and removes it from the DOM once the animation finishes. */
function dismissToast(toast) {
  if (!toast.isConnected) return;
  toast.classList.add('is-leaving');
  toast.addEventListener('animationend', () => toast.remove(), { once: true });
}

const CHART_COLORS = {
  temperature: '#0a84ff',
  humidity: '#5ac8fa',
  wind: '#64d2ff',
};

/** Builds shared Chart.js options for a compact line chart with a given axis-label unit. */
function buildChartOptions(unitSuffix) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 400 },
    plugins: { legend: { display: false } },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } },
      y: {
        grid: { color: 'rgba(128, 128, 128, 0.15)' },
        ticks: { callback: (value) => `${value}${unitSuffix}` },
      },
    },
  };
}

/** Lazily creates the three Chart.js instances against their canvas elements. */
function ensureCharts() {
  if (charts) return charts;
  charts = {
    temperature: new Chart(dom.temperatureCanvas, {
      type: 'line',
      data: { labels: [], datasets: [{ data: [], borderColor: CHART_COLORS.temperature, backgroundColor: 'rgba(10, 132, 255, 0.15)', fill: true, tension: 0.4 }] },
      options: buildChartOptions('°'),
    }),
    humidity: new Chart(dom.humidityCanvas, {
      type: 'line',
      data: { labels: [], datasets: [{ data: [], borderColor: CHART_COLORS.humidity, backgroundColor: 'rgba(90, 200, 250, 0.15)', fill: true, tension: 0.4 }] },
      options: buildChartOptions('%'),
    }),
    wind: new Chart(dom.windCanvas, {
      type: 'line',
      data: { labels: [], datasets: [{ data: [], borderColor: CHART_COLORS.wind, backgroundColor: 'rgba(100, 210, 255, 0.15)', fill: true, tension: 0.4 }] },
      options: buildChartOptions(''),
    }),
  };
  return charts;
}

/** Updates the temperature, humidity, and wind charts from the next 12 hours of data. */
export function updateCharts(hourly, unit, windUnit, timezoneOffset) {
  const chartInstances = ensureCharts();
  const sample = hourly.slice(0, 12);
  const labels = sample.map((hour) => formatHourLabel(hour.dt, timezoneOffset));

  chartInstances.temperature.data.labels = labels;
  chartInstances.temperature.data.datasets[0].data = sample.map((hour) => formatTemperature(hour.tempC, unit));
  chartInstances.temperature.update();

  chartInstances.humidity.data.labels = labels;
  chartInstances.humidity.data.datasets[0].data = sample.map((hour) => hour.humidity);
  chartInstances.humidity.update();

  chartInstances.wind.data.labels = labels;
  chartInstances.wind.data.datasets[0].data = sample.map((hour) => formatWindSpeed(hour.windSpeedMs, windUnit));
  chartInstances.wind.update();
}
