import { escapeHtml } from './core.js';

// Власний векторний малюнок білочки; колір хутра та аксесуар задаються в locations.json.
export function squirrelSvg({ fur = '#d9772b', item = '🌰' } = {}) {
  const color = /^#[0-9a-f]{3,8}$/i.test(fur) ? fur : '#d9772b';
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <g stroke="#4a2410" stroke-width="3.5" stroke-linejoin="round">
    <path class="tail" fill="${color}" d="M112 168C170 178 196 130 180 92c-8-20 4-30 8-42C196 22 160 6 138 24c-24 20-12 48 6 66 14 16 8 40-24 44z"/>
    <ellipse cx="90" cy="135" rx="42" ry="46" fill="${color}"/>
    <ellipse cx="82" cy="143" rx="24" ry="32" fill="#fbe6c8" stroke="none"/>
    <path fill="${color}" d="M48 56 40 12l32 28zM112 56l8-44-32 28z"/>
    <ellipse cx="80" cy="72" rx="42" ry="36" fill="${color}"/>
    <ellipse cx="80" cy="88" rx="25" ry="17" fill="#fbe6c8" stroke="none"/>
    <ellipse cx="62" cy="181" rx="22" ry="9" fill="${color}"/><ellipse cx="116" cy="181" rx="22" ry="9" fill="${color}"/>
  </g>
  <g fill="#23120a"><circle cx="63" cy="68" r="7.5"/><circle cx="97" cy="68" r="7.5"/><ellipse cx="80" cy="81" rx="6" ry="4.5"/></g>
  <g fill="#fff"><circle cx="65.5" cy="65" r="2.6"/><circle cx="99.5" cy="65" r="2.6"/></g>
  <path d="M71 90q9 8 18 0" fill="none" stroke="#23120a" stroke-width="3" stroke-linecap="round"/>
  <text x="82" y="150" font-size="40" text-anchor="middle">${escapeHtml(item)}</text>
  <g fill="${color}" stroke="#4a2410" stroke-width="3.5"><ellipse cx="55" cy="137" rx="10" ry="13"/><ellipse cx="109" cy="137" rx="10" ry="13"/></g>
</svg>`;
}
