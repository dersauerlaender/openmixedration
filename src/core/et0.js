// Referenzverdunstung ET0 (mm) nach FAO-56 Penman-Monteith, stündliche Form (Gl. 53), aus den Messwerten einer Station.
// ET0 gilt für kurzes Gras; für eine Anschnittfläche ist sie nur ein Maß, wie stark das Wetter trocknet.

const RAD = Math.PI / 180;

/** Höhe des Windmessers über Grund, wenn nichts angegeben ist (m) */
export const DEFAULT_WIND_HEIGHT_M = 2.5;

/** Windgeschwindigkeit auf 2 m umgerechnet (FAO-56 Gl. 47) @param {number} ms @param {number} heightM */
export const windAt2m = (ms, heightM) => ms * 4.87 / Math.log(67.8 * heightM - 5.42);

/** Mittlere Strahlung am Rand der Atmosphäre (MJ/m² je Stunde) @param {number} fromMs @param {number} toMs @param {number} latitude @param {number} longitude */
function extraterrestrial(fromMs, toMs, latitude, longitude) {
  const steps = Math.max(1, Math.round((toMs - fromMs) / 600e3));
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const d = new Date(fromMs + (i + 0.5) * (toMs - fromMs) / steps);
    const day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    const distance = 1 + 0.033 * Math.cos(2 * Math.PI * day / 365);
    const declination = 0.409 * Math.sin(2 * Math.PI * day / 365 - 1.39);
    const b = 2 * Math.PI * (day - 81) / 364;
    const equation = 0.1645 * Math.sin(2 * b) - 0.1255 * Math.cos(b) - 0.025 * Math.sin(b);
    const hourAngle = Math.PI / 12 * (d.getUTCHours() + d.getUTCMinutes() / 60 + longitude / 15 + equation - 12);
    const sinHeight = Math.sin(latitude * RAD) * Math.sin(declination) + Math.cos(latitude * RAD) * Math.cos(declination) * Math.cos(hourAngle);
    sum += 60 * 0.082 * distance * Math.max(0, sinHeight);
  }
  return sum / steps;
}

/**
 * Verdunstung in einem Zeitabschnitt mit mittleren Messwerten. `clearness` ist das Verhältnis der gemessenen zur
 * Strahlung bei klarem Himmel; nachts gilt der letzte Wert vom Tag, deshalb wird er zurückgegeben.
 * @param {{fromMs:number, toMs:number, tempC:number, humidity:number, solarWm2:number, windMs:number, pressureHpa:number}} x
 * @param {{latitude:number, longitude:number, windHeightM?:number}} site @param {number} [clearness]
 * @returns {{et0Mm:number, clearness:number}}
 */
export function et0Interval(x, site, clearness = 0.6) {
  const T = x.tempC, P = x.pressureHpa / 10;
  const saturation = 0.6108 * Math.exp(17.27 * T / (T + 237.3));
  const vapour = saturation * Math.min(100, x.humidity) / 100;
  const slope = 4098 * saturation / (T + 237.3) ** 2;
  const gamma = 0.000665 * P;
  const altitude = Math.max(0, 293 / 0.0065 * (1 - (P / 101.3) ** (1 / 5.26)));
  const solar = Math.max(0, x.solarWm2) * 0.0036;
  const clearSky = (0.75 + 2e-5 * altitude) * extraterrestrial(x.fromMs, x.toMs, site.latitude, site.longitude);
  const ratio = clearSky > 0.4 ? Math.min(1, Math.max(0.3, solar / clearSky)) : clearness; // bei tiefer Sonne unsicher
  const longwave = 2.043e-10 * (T + 273.16) ** 4 * (0.34 - 0.14 * Math.sqrt(vapour)) * (1.35 * ratio - 0.35);
  const net = 0.77 * solar - longwave;
  const ground = (net > 0 ? 0.1 : 0.5) * net;
  const u2 = windAt2m(Math.max(0, x.windMs), site.windHeightM ?? DEFAULT_WIND_HEIGHT_M);
  const perHour = (0.408 * slope * (net - ground) + gamma * 37 / (T + 273) * u2 * (saturation - vapour)) / (slope + gamma * (1 + 0.34 * u2));
  return { et0Mm: Math.max(0, perHour) * (x.toMs - x.fromMs) / 3600e3, clearness: ratio };
}
