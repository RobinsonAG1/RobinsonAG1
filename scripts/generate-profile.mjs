#!/usr/bin/env node
/**
 * Genera las tarjetas SVG del perfil de GitHub con el estilo "Aurea":
 *   - assets/activity-{dark,light}.svg  -> mapa de contribuciones + racha
 *   - assets/stats-{dark,light}.svg     -> resumen de estadísticas
 *   - assets/banner-{dark,light}.svg    -> cabecera del perfil
 *
 * Datos: https://github.com/users/<usuario>/contributions (público, sin token)
 *        https://api.github.com/users/<usuario>
 * Los datos se cachean en data/ para que el workflow nunca rompa las tarjetas
 * si GitHub no responde.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
const DATA_DIR = path.join(ROOT, 'data');

const USERNAME = process.env.PROFILE_USERNAME || 'RobinsonAG1';
const DISPLAY_NAME = 'Robinson Aguilar';
const HANDLE = `@${USERNAME}`;
const LOCATION = 'Colombia';
const TAGLINE = 'Construyendo ideas con código: Python, Java, TypeScript y Godot.';

const COLS = 36; // semanas visibles en la tarjeta de actividad
const CARD = { w: 1313, h: 466 };
const GRID = {
  x: 148,
  y: 190,
  cell: 25,
  pitchX: (1096 - 25) / (COLS - 1), // 30.6
  pitchY: 32,
};
const FONT =
  "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Roboto, Arial, sans-serif";

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;
const parseDay = (s) => new Date(`${s}T00:00:00Z`);
const isoDay = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * DAY_MS);
const mondayOf = (d) => addDays(d, -((d.getUTCDay() + 6) % 7));
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v) => Number(v.toFixed(2));
const fmtInt = (v) => Math.round(v).toLocaleString('es-CO');
const fmtLongDate = (iso) => {
  const d = parseDay(iso);
  return `${d.getUTCDate()} de ${MONTHS_LONG[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
};
const fmtShortDate = (iso) => {
  const d = parseDay(iso);
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
};

async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonIfChanged(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const next = `${JSON.stringify(data, null, 2)}\n`;
  let prev = null;
  try {
    prev = await readFile(file, 'utf8');
  } catch {}
  if (prev !== next) await writeFile(file, next, 'utf8');
}

async function writeText(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, 'utf8');
}

/* ------------------------------------------------------------------ */
/* Datos                                                               */
/* ------------------------------------------------------------------ */

async function fetchContributionDays(username) {
  const url = `https://github.com/users/${encodeURIComponent(username)}/contributions`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; profile-card-generator/1.0)',
      Accept: 'text/html',
    },
  });
  if (!res.ok) throw new Error(`GitHub respondió ${res.status} al pedir las contribuciones`);
  const html = await res.text();

  // 1) contar contribuciones por id de celda usando los tooltips
  const counts = new Map();
  const tipRe = /<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([\s\S]*?)<\/tool-tip>/g;
  for (const m of html.matchAll(tipRe)) {
    const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const num = text.match(/([\d.,]+)\s+contributions?/);
    counts.set(m[1], num ? Number(num[1].replace(/[^\d]/g, '')) : 0);
  }

  // 2) mapear cada celda a su fecha
  const days = [];
  const tdRe = /<td\b([^>]*)>/g;
  for (const m of html.matchAll(tdRe)) {
    const attrs = m[1];
    const date = attrs.match(/\bdata-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
    if (!date) continue;
    const id = attrs.match(/\bid="([^"]+)"/)?.[1];
    const level = Number(attrs.match(/\bdata-level="(\d+)"/)?.[1] ?? 0);
    const count = id ? counts.get(id) ?? 0 : 0;
    days.push({ date, count, level });
  }
  if (days.length < 300) throw new Error(`Calendario incompleto (${days.length} días)`);
  days.sort((a, b) => a.date.localeCompare(b.date));
  return days;
}

async function loadContributions() {
  const cacheFile = path.join(DATA_DIR, 'contributions.json');
  const cached = await readJson(cacheFile);
  if (process.env.PROFILE_OFFLINE === '1' && cached?.days?.length) return cached.days;
  try {
    const days = await fetchContributionDays(USERNAME);
    // En la caché solo guardamos los días con actividad: así el archivo no
    // cambia cada día que la ventana móvil avanza, y el workflow solo hace
    // commit cuando hay contribuciones nuevas o actualizadas.
    const active = days.filter((d) => d.count > 0).map(({ date, count }) => ({ date, count }));
    await writeJsonIfChanged(cacheFile, { username: USERNAME, days: active });
    return days;
  } catch (err) {
    if (cached?.days?.length) {
      console.warn(`[aviso] No se pudieron obtener datos frescos (${err.message}). Uso la caché local.`);
      return cached.days;
    }
    throw err;
  }
}

async function fetchProfile(username) {
  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
    headers: {
      'User-Agent': 'profile-card-generator',
      Accept: 'application/vnd.github+json',
      ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`API de GitHub respondió ${res.status}`);
  const u = await res.json();
  return {
    login: u.login,
    name: u.name || DISPLAY_NAME,
    public_repos: u.public_repos,
    followers: u.followers,
    created_at: u.created_at,
  };
}

async function loadProfile() {
  const cacheFile = path.join(DATA_DIR, 'profile.json');
  const cached = await readJson(cacheFile);
  if (process.env.PROFILE_OFFLINE === '1' && cached?.login) return cached;
  try {
    const profile = await fetchProfile(USERNAME);
    await writeJsonIfChanged(cacheFile, profile);
    return profile;
  } catch (err) {
    if (cached?.login) {
      console.warn(`[aviso] No se pudo obtener el perfil (${err.message}). Uso la caché local.`);
      return cached;
    }
    return { login: USERNAME, name: DISPLAY_NAME, public_repos: 0, followers: 0 };
  }
}

/* ------------------------------------------------------------------ */
/* Modelo                                                              */
/* ------------------------------------------------------------------ */

function buildModel(days, profile) {
  const today = parseDay(new Date().toISOString().slice(0, 10));
  const todayIso = isoDay(today);
  const byDate = new Map(days.map((d) => [d.date, d.count]));

  // --- ventana visible: últimas COLS semanas (lunes a domingo)
  const endMonday = mondayOf(today);
  const startMonday = addDays(endMonday, -7 * (COLS - 1));
  const weeks = [];
  for (let c = 0; c < COLS; c++) {
    const week = [];
    for (let r = 0; r < 7; r++) {
      const d = addDays(startMonday, c * 7 + r);
      const date = isoDay(d);
      week.push({ date, count: byDate.get(date) ?? 0, future: d > today });
    }
    weeks.push(week);
  }

  // --- racha de semanas activas (columnas con al menos 1 contribución)
  const activeCols = weeks.map((w) => w.some((d) => !d.future && d.count > 0));
  let best = { start: 0, len: 0 };
  for (let i = 0; i < COLS; ) {
    if (!activeCols[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < COLS && activeCols[j]) j++;
    const len = j - i;
    if (len >= best.len) best = { start: i, len }; // empate: la más reciente
    i = j;
  }
  let streakRange = null;
  if (best.len > 0) {
    const first = weeks[best.start].find((d) => !d.future) ?? weeks[best.start][0];
    const lastWeek = weeks[best.start + best.len - 1];
    const lastReal = [...lastWeek].reverse().find((d) => !d.future) ?? lastWeek[6];
    streakRange = { start: first.date, end: lastReal.date };
  }

  // --- estadísticas del año en curso
  const year = today.getUTCFullYear();
  const yearStart = `${year}-01-01`;
  const yearDays = days
    .filter((d) => d.date >= yearStart && d.date <= todayIso)
    .sort((a, b) => a.date.localeCompare(b.date));

  let total = 0;
  let activeDays = 0;
  let bestDay = { date: null, count: 0 };
  let longestStreak = 0;
  let run = 0;
  let prevDate = null;
  for (const d of yearDays) {
    total += d.count;
    if (d.count > 0) {
      activeDays++;
      if (bestDay.date === null || d.count > bestDay.count) bestDay = { date: d.date, count: d.count };
      if (prevDate && parseDay(d.date) - parseDay(prevDate) === DAY_MS) run++;
      else run = 1;
      if (run > longestStreak) longestStreak = run;
      prevDate = d.date;
    } else {
      run = 0;
      prevDate = null;
    }
  }

  // --- días destacados (top 3 del año) para las celdas con acento especial
  const topDays = [...yearDays]
    .filter((d) => d.count >= 20)
    .sort((a, b) => b.count - a.count || a.date.localeCompare(b.date))
    .slice(0, 3);
  const accentByDate = new Map();
  topDays.forEach((d, i) => accentByDate.set(d.date, i));

  // --- etiquetas de mes: primera columna cuya semana contiene el día 1
  const monthLabels = [];
  {
    const startIso = isoDay(startMonday);
    const endIso = isoDay(endMonday);
    let y = startMonday.getUTCFullYear();
    let m = startMonday.getUTCMonth();
    while (true) {
      const firstIso = isoDay(new Date(Date.UTC(y, m, 1)));
      if (firstIso > endIso) break;
      if (firstIso >= startIso) {
        for (let c = 0; c < COLS; c++) {
          if (weeks[c].some((d) => d.date === firstIso)) {
            const raw = MONTHS_SHORT[m];
            monthLabels.push({ col: c, label: raw === 'sept' ? 'Sept' : capitalize(raw) });
            break;
          }
        }
      }
      m++;
      if (m > 11) {
        m = 0;
        y++;
      }
    }
  }

  return {
    today: todayIso,
    year,
    weeks,
    activeCols,
    bestStreak: best,
    streakRange,
    monthLabels,
    accentByDate,
    stats: {
      total,
      activeDays,
      bestDay,
      longestStreak,
      publicRepos: profile.public_repos ?? 0,
      year,
    },
  };
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ------------------------------------------------------------------ */
/* Paletas                                                             */
/* ------------------------------------------------------------------ */

const P = {
  dark: {
    rootBg: '#0a0a0a',
    panel: '#151515',
    panelStroke: '#232323',
    title: '#f4f1ea',
    text: '#e9e5dc',
    muted: '#8f8f8f',
    label: '#929292',
    buttonBg: '#151515',
    buttonStroke: '#2e2e2e',
    buttonText: '#f2efe9',
    buttonIcon: '#9d9d9d',
    pill: ['#3e2c12', '#2b2012'],
    pillStroke: '#5c431e',
    flameOffOuter: '#3a3a3a',
    flameOffInner: '#494949',
    empty: '#202020',
    levels: ['#685e37', '#857943', '#a2944f', '#b9a75d', '#cbb86b', '#dac777'],
    cellHigh: ['#f8eaae', '#e6d07c'],
    aurora: [
      ['#e58fb7', '#f1d88c'],
      ['#4fa774', '#d9c472', '#8b6fd0'],
      ['#8a6fd0', '#d8b56a', '#5aa37a'],
    ],
    statNumber: ['#f6e3a0', '#d9b45d'],
    tileBg: '#151515',
    tileStroke: '#232323',
    cardBg: ['#161512', '#0c0c0b'],
    cardStroke: '#26231d',
    glow: '#e6b34a',
    goldText: ['#f6e3a1', '#d2ad55'],
    pillBadgeBg: '#1c1810',
    pillBadgeStroke: '#3a2f18',
    pillBadgeText: '#e2c675',
    subtitle: '#c3bdb0',
    meta: '#918b7e',
    ring: ['#e8c874', '#6e5526'],
    ringInner: '#13110d',
    ringDash: '#3a2f1b',
    dots: '#3a3226',
    sparkle: '#e2c675',
  },
  light: {
    rootBg: '#ffffff',
    panel: '#fbf8f0',
    panelStroke: '#e9e1cf',
    title: '#221c13',
    text: '#2a2419',
    muted: '#7c7361',
    label: '#847a65',
    buttonBg: '#fffdf8',
    buttonStroke: '#e2d8c1',
    buttonText: '#2a2419',
    buttonIcon: '#96896f',
    pill: ['#f5e8c6', '#f0e0b8'],
    pillStroke: '#e0ca92',
    flameOffOuter: '#d8cfba',
    flameOffInner: '#e6dfcf',
    empty: '#ece6d8',
    levels: ['#dccb93', '#ceb873', '#bea250', '#aa8a35', '#977522', '#85631a'],
    cellHigh: ['#85631a', '#a98530'],
    aurora: [
      ['#d9749e', '#e8b44c'],
      ['#2f8f5b', '#d2ae4a', '#6f52b8'],
      ['#6f52b8', '#c9a24a', '#3a9166'],
    ],
    statNumber: ['#a07c26', '#7d5f16'],
    tileBg: '#fbf8f0',
    tileStroke: '#e9e1cf',
    cardBg: ['#fdfaf3', '#f4ecda'],
    cardStroke: '#e6dcc4',
    glow: '#e6b34a',
    goldText: ['#b8902f', '#8a6a1d'],
    pillBadgeBg: '#f5ebce',
    pillBadgeStroke: '#e6d4a3',
    pillBadgeText: '#84641c',
    subtitle: '#5f5748',
    meta: '#7b705c',
    ring: ['#c29a3c', '#e6c87a'],
    ringInner: '#fffdf8',
    ringDash: '#d9c79c',
    dots: '#e3d8c1',
    sparkle: '#b08a2f',
  },
};

/* ------------------------------------------------------------------ */
/* Piezas SVG reutilizables                                            */
/* ------------------------------------------------------------------ */

function flamePaths({ outerFill, innerFill, gradientId = null }) {
  // Icono de llama en una caja de 24x24 (se posiciona con transform)
  const outer = gradientId ? `url(#${gradientId}-outer)` : outerFill;
  const inner = gradientId ? `url(#${gradientId}-inner)` : innerFill;
  return `
    <path d="M12.9 1.6c.2 3.1 1.4 5.3 3.2 7.2 1.7 1.8 3.2 3.8 3.2 6.7 0 4.1-3.3 7.3-7.3 7.3s-7.3-3.2-7.3-7.3c0-2.3.9-4.2 2.3-5.7.4 1.4 1.1 2.4 2 3 .1-4.5 1.4-8.4 3.9-11.2z" fill="${outer}"/>
    <path d="M12.5 11.2c1.2 1.8 2.7 2.9 2.7 5 0 1.7-1.4 3.1-3.1 3.1s-3.1-1.4-3.1-3.1c0-1.6.9-2.7 1.9-3.6.3.8.8 1.3 1.4 1.6 0-1-.1-2 .2-3z" fill="${inner}"/>`;
}

function flameAt(cx, cy, size, opts) {
  const scale = size / 24;
  return `<g transform="translate(${n(cx - 12 * scale)} ${n(cy - 12 * scale)}) scale(${n(scale)})">${flamePaths(opts)}</g>`;
}

function flameDefs(ids) {
  return ids
    .map(
      (id) => `
    <linearGradient id="${id}-outer" x1="0" y1="1" x2="0.55" y2="0">
      <stop offset="0" stop-color="#ff5a1f"/>
      <stop offset="0.45" stop-color="#ff8a1e"/>
      <stop offset="1" stop-color="#ffc93c"/>
    </linearGradient>
    <linearGradient id="${id}-inner" x1="0" y1="1" x2="0.4" y2="0">
      <stop offset="0" stop-color="#ffd24a"/>
      <stop offset="1" stop-color="#fff3b0"/>
    </linearGradient>`,
    )
    .join('');
}

function calendarIcon(x, y, color) {
  return `
  <g transform="translate(${x} ${y})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="1" y="3" width="20" height="18" rx="4"/>
    <path d="M6.5 1v4M15.5 1v4M1.5 8.5h19"/>
    <circle cx="7.5" cy="13.5" r="1.1" fill="${color}" stroke="none"/>
    <circle cx="12.5" cy="13.5" r="1.1" fill="${color}" stroke="none"/>
  </g>`;
}

/* ------------------------------------------------------------------ */
/* Tarjeta de actividad                                                */
/* ------------------------------------------------------------------ */

function renderActivity(model, pal, scheme) {
  const id = (s) => `a-${scheme}-${s}`;
  const W = CARD.w;
  const H = CARD.h;
  const PANEL = { x: 53, y: 86, w: 1207, h: 368, r: 22 };
  const { x: gx, y: gy, cell, pitchX, pitchY } = GRID;

  const streak = model.bestStreak;
  const streakLabel =
    streak.len === 1
      ? '1 semana activa consecutiva'
      : `${streak.len} semanas activas consecutivas`;
  const title = streak.len > 0 ? streakLabel : 'Aún sin actividad este año';
  const showPill = streak.len > 0;

  // --- definiciones
  const levelGradients = pal.levels
    .map(
      (c, i) => `
    <linearGradient id="${id(`lvl-${i + 1}`)}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c}"/>
      <stop offset="1" stop-color="${shade(c, 1.1)}"/>
    </linearGradient>`,
    )
    .join('');
  const highGrad = `
    <linearGradient id="${id('cell-high')}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${pal.cellHigh[0]}"/>
      <stop offset="1" stop-color="${pal.cellHigh[1]}"/>
    </linearGradient>`;
  const auroraGrads = pal.aurora
    .map(
      (stops, i) => `
    <linearGradient id="${id(`aurora-${i}`)}" x1="0" y1="0" x2="1" y2="1">
      ${stops.map((c, j) => `<stop offset="${n(j / (stops.length - 1))}" stop-color="${c}"/>`).join('')}
    </linearGradient>`,
    )
    .join('');

  // --- encabezado
  const header = `
    ${flameAt(69, 42, 27, { gradientId: id('flame') })}
    <text x="96" y="51.5" font-family="${FONT}" font-size="27.5" font-weight="700" fill="${pal.title}" letter-spacing="-0.2">${esc(title)}</text>
    <g>
      <rect x="1092" y="16" width="172" height="53" rx="13" fill="${pal.buttonBg}" stroke="${pal.buttonStroke}" stroke-width="1.5"/>
      <text x="1114" y="49.5" font-family="${FONT}" font-size="20.5" font-weight="500" fill="${pal.buttonText}">Este año</text>
      ${calendarIcon(1229, 31, pal.buttonIcon)}
    </g>`;

  // --- fila de llamas por semana
  const flameCy = 128;
  const centerX = (c) => gx + c * pitchX + cell / 2;
  let pill = '';
  if (showPill) {
    const x1 = centerX(streak.start) - 15.5;
    const x2 = centerX(streak.start + streak.len - 1) + 15.5;
    const rangeText =
      model.streakRange
        ? `Mejor racha: ${streak.len} ${streak.len === 1 ? 'semana activa' : 'semanas activas'} (${fmtShortDate(model.streakRange.start)} – ${fmtShortDate(model.streakRange.end)})`
        : '';
    pill = `
    <g>
      <rect x="${n(x1)}" y="109" width="${n(x2 - x1)}" height="38" rx="11" fill="url(#${id('pill')})" stroke="${pal.pillStroke}" stroke-width="1" stroke-opacity="0.55">${rangeText ? `<title>${esc(rangeText)}</title>` : ''}</rect>
    </g>`;
  }
  let flames = '';
  for (let c = 0; c < COLS; c++) {
    const active = model.activeCols[c];
    const opts = active
      ? { gradientId: id('flame') }
      : { outerFill: pal.flameOffOuter, innerFill: pal.flameOffInner };
    const cx = centerX(c);
    const inStreak = showPill && c >= streak.start && c < streak.start + streak.len;
    const opacity = active ? (inStreak ? 1 : 0.92) : 1;
    flames += `<g opacity="${opacity}">${flameAt(cx, flameCy, 19, opts)}</g>`;
  }

  // --- etiquetas de meses
  let months = '';
  for (const ml of model.monthLabels) {
    months += `<text x="${n(gx + ml.col * pitchX)}" y="177" font-family="${FONT}" font-size="16.5" font-weight="500" fill="${pal.label}" letter-spacing="0.1">${esc(ml.label)}</text>`;
  }

  // --- etiquetas de días (Lun, Mié, Vie, Dom)
  const weekdayRows = [
    [0, 'Lun'],
    [2, 'Mié'],
    [4, 'Vie'],
    [6, 'Dom'],
  ];
  let weekdays = '';
  for (const [row, label] of weekdayRows) {
    const cy = gy + row * pitchY + cell / 2;
    weekdays += `<text x="128" y="${n(cy + 5.5)}" text-anchor="end" font-family="${FONT}" font-size="15.5" font-weight="500" fill="${pal.label}" letter-spacing="0.2">${label}</text>`;
  }

  // --- celdas
  let cells = '';
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < 7; r++) {
      const day = model.weeks[c][r];
      const x = gx + c * pitchX;
      const y = gy + r * pitchY;
      let fill = pal.empty;
      if (!day.future && day.count > 0) {
        const accent = model.accentByDate.get(day.date);
        if (accent !== undefined) fill = `url(#${id(`aurora-${accent}`)})`;
        else if (day.count >= 30) fill = `url(#${id('cell-high')})`;
        else {
          const t =
            day.count >= 23 ? 5 : day.count >= 13 ? 4 : day.count >= 7 ? 3 : day.count >= 4 ? 2 : day.count >= 2 ? 1 : 0;
          fill = `url(#${id(`lvl-${t + 1}`)})`;
        }
      }
      const tip = day.future
        ? ''
        : day.count === 0
          ? `Sin contribuciones el ${fmtLongDate(day.date)}`
          : `${fmtInt(day.count)} ${day.count === 1 ? 'contribución' : 'contribuciones'} el ${fmtLongDate(day.date)}`;
      cells += `<rect x="${n(x)}" y="${n(y)}" width="${cell}" height="${cell}" rx="8" fill="${fill}">${tip ? `<title>${esc(tip)}</title>` : ''}</rect>`;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="${id('t')} ${id('d')}">
  <title id="${id('t')}">${esc(title)}</title>
  <desc id="${id('d')}">Mapa de contribuciones de ${esc(USERNAME)} en GitHub: ${esc(title)}. ${fmtInt(model.stats.total)} contribuciones y ${fmtInt(model.stats.activeDays)} días activos en ${model.year}.</desc>
  <defs>
    <style>text { font-variant-numeric: tabular-nums; }</style>
    <linearGradient id="${id('pill')}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${pal.pill[0]}"/>
      <stop offset="1" stop-color="${pal.pill[1]}"/>
    </linearGradient>
    ${flameDefs([id('flame')])}
    ${levelGradients}
    ${highGrad}
    ${auroraGrads}
  </defs>
  <rect x="0" y="0" width="${W}" height="${H}" fill="${pal.rootBg}"/>
  ${header}
  <rect x="${PANEL.x}" y="${PANEL.y}" width="${PANEL.w}" height="${PANEL.h}" rx="${PANEL.r}" fill="${pal.panel}" stroke="${pal.panelStroke}" stroke-width="1.5"/>
  ${pill}
  ${flames}
  ${months}
  ${weekdays}
  ${cells}
</svg>
`;
}

/* ------------------------------------------------------------------ */
/* Tarjeta de estadísticas                                             */
/* ------------------------------------------------------------------ */

function renderStats(model, pal, scheme) {
  const id = (s) => `s-${scheme}-${s}`;
  const W = CARD.w;
  const H = 138;
  const marginX = 53;
  const gap = 16;
  const tileW = (1207 - gap * 3) / 4;
  const tileH = 118;
  const tileY = 10;

  const items = [
    { value: fmtInt(model.stats.total), label: 'contribuciones este año' },
    { value: fmtInt(model.stats.activeDays), label: 'días activos este año' },
    { value: fmtInt(model.stats.longestStreak), label: 'días de mejor racha' },
    { value: fmtInt(model.stats.publicRepos), label: 'repositorios públicos' },
  ];

  let tiles = '';
  items.forEach((it, i) => {
    const x = marginX + i * (tileW + gap);
    tiles += `
  <g>
    <rect x="${n(x)}" y="${tileY}" width="${n(tileW)}" height="${tileH}" rx="20" fill="${pal.tileBg}" stroke="${pal.tileStroke}" stroke-width="1.5"/>
    <text x="${n(x + 28)}" y="${tileY + 66}" font-family="${FONT}" font-size="44" font-weight="800" fill="url(#${id('num')})" letter-spacing="-1">${esc(it.value)}</text>
    <text x="${n(x + 29)}" y="${tileY + 95}" font-family="${FONT}" font-size="16.5" font-weight="500" fill="${pal.label}">${esc(it.label)}</text>
    <g opacity="0.95">${flameAt(x + tileW - 38, tileY + 38, 24, { gradientId: id('flame') })}</g>
  </g>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Estadísticas de ${esc(USERNAME)} en GitHub">
  <defs>
    <style>text { font-variant-numeric: tabular-nums; }</style>
    <linearGradient id="${id('num')}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${pal.statNumber[0]}"/>
      <stop offset="1" stop-color="${pal.statNumber[1]}"/>
    </linearGradient>
    ${flameDefs([id('flame')])}
  </defs>
  <rect x="0" y="0" width="${W}" height="${H}" fill="${pal.rootBg}"/>
  ${tiles}
</svg>
`;
}

/* ------------------------------------------------------------------ */
/* Banner                                                              */
/* ------------------------------------------------------------------ */

function renderBanner(pal, scheme) {
  const id = (s) => `b-${scheme}-${s}`;
  const W = 1313;
  const H = 300;
  const cx = 1056;
  const cy = 150;

  const pillText = 'DESARROLLO DE SOFTWARE · SENA';
  const pillW = 332;
  const pillH = 34;
  const pillX = 70;
  const pillY = 50;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(DISPLAY_NAME)} — ${esc(HANDLE)}">
  <defs>
    <style>text { font-variant-numeric: tabular-nums; }</style>
    <linearGradient id="${id('bg')}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${pal.cardBg[0]}"/>
      <stop offset="1" stop-color="${pal.cardBg[1]}"/>
    </linearGradient>
    <radialGradient id="${id('glow')}" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${pal.glow}" stop-opacity="0.30"/>
      <stop offset="0.55" stop-color="${pal.glow}" stop-opacity="0.08"/>
      <stop offset="1" stop-color="${pal.glow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${id('gold')}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${pal.goldText[0]}"/>
      <stop offset="1" stop-color="${pal.goldText[1]}"/>
    </linearGradient>
    <linearGradient id="${id('ring')}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${pal.ring[0]}"/>
      <stop offset="1" stop-color="${pal.ring[1]}"/>
    </linearGradient>
    <pattern id="${id('dots')}" width="22" height="22" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.2" fill="${pal.dots}"/>
    </pattern>
    ${flameDefs([id('flame')])}
  </defs>
  <rect x="0" y="0" width="${W}" height="${H}" fill="${pal.rootBg}"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="26" fill="url(#${id('bg')})" stroke="${pal.cardStroke}" stroke-width="1.5"/>
  <rect x="${cx - 300}" y="16" width="560" height="268" rx="22" fill="url(#${id('dots')})" opacity="0.55"/>
  <circle cx="${cx}" cy="${cy}" r="250" fill="url(#${id('glow')})"/>

  <!-- insignia -->
  <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${pal.pillBadgeBg}" stroke="${pal.pillBadgeStroke}" stroke-width="1.2"/>
  <text x="${pillX + pillW / 2}" y="${pillY + 22}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" letter-spacing="1.6" fill="${pal.pillBadgeText}">${esc(pillText)}</text>

  <!-- nombre -->
  <text x="68" y="165" font-family="${FONT}" font-size="72" font-weight="800" fill="${pal.text}" letter-spacing="-1.6">Robinson<tspan fill="url(#${id('gold')})"> Aguilar</tspan></text>

  <!-- línea decorativa -->
  <rect x="72" y="187" width="64" height="3" rx="1.5" fill="url(#${id('gold')})"/>

  <!-- tagline y meta -->
  <text x="72" y="222" font-family="${FONT}" font-size="21" font-weight="500" fill="${pal.subtitle}">${esc(TAGLINE)}</text>
  <text x="72" y="256" font-family="${FONT}" font-size="17.5" font-weight="600" fill="${pal.meta}" letter-spacing="0.2"><tspan fill="${pal.pillBadgeText}">${esc(HANDLE)}</tspan>  ·  ${esc(LOCATION)}</text>

  <!-- emblema -->
  <circle cx="${cx}" cy="${cy}" r="94" fill="${pal.ringInner}" stroke="url(#${id('ring')})" stroke-width="1.8"/>
  <circle cx="${cx}" cy="${cy}" r="78" fill="none" stroke="${pal.ringDash}" stroke-width="1.6" stroke-dasharray="2 8" stroke-linecap="round"/>
  ${flameAt(cx, cy, 68, { gradientId: id('flame') })}

  <!-- destellos -->
  ${sparkle(cx - 132, cy - 66, 9, pal.sparkle, 0.9)}
  ${sparkle(cx + 116, cy - 82, 6, pal.sparkle, 0.65)}
  ${sparkle(cx + 128, cy + 70, 8, pal.sparkle, 0.75)}
  ${sparkle(cx - 118, cy + 86, 5, pal.sparkle, 0.55)}
</svg>
`;
}

function sparkle(cx, cy, r, color, opacity) {
  return `<path d="M${cx} ${cy - r} Q${cx + r * 0.18} ${cy - r * 0.18} ${cx + r} ${cy} Q${cx + r * 0.18} ${cy + r * 0.18} ${cx} ${cy + r} Q${cx - r * 0.18} ${cy + r * 0.18} ${cx - r} ${cy} Q${cx - r * 0.18} ${cy - r * 0.18} ${cx} ${cy - r}Z" fill="${color}" opacity="${opacity}"/>`;
}

/* ------------------------------------------------------------------ */
/* Utilidad de color                                                   */
/* ------------------------------------------------------------------ */

function shade(hex, factor) {
  const h = hex.replace('#', '');
  const num = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((num >> 16) & 255) * factor);
  const g = clamp(((num >> 8) & 255) * factor);
  const b = clamp((num & 255) * factor);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  console.log(`Generando tarjetas para ${USERNAME}...`);
  const [days, profile] = await Promise.all([loadContributions(), loadProfile()]);
  const model = buildModel(days, profile);
  const s = model.stats;

  console.log(
    `Ventana: ${model.weeks[0][0].date} → ${model.today} · racha de semanas: ${model.bestStreak.len}` +
      (model.streakRange ? ` (${model.streakRange.start} → ${model.streakRange.end})` : '') +
      ` · ${s.total} contribuciones · ${s.activeDays} días activos · mejor racha diaria: ${s.longestStreak} · récord: ${s.bestDay.count} (${s.bestDay.date}) · repos: ${s.publicRepos}`,
  );

  const outputs = [
    ['assets/activity-dark.svg', renderActivity(model, P.dark, 'dark')],
    ['assets/activity-light.svg', renderActivity(model, P.light, 'light')],
    ['assets/stats-dark.svg', renderStats(model, P.dark, 'dark')],
    ['assets/stats-light.svg', renderStats(model, P.light, 'light')],
    ['assets/banner-dark.svg', renderBanner(P.dark, 'dark')],
    ['assets/banner-light.svg', renderBanner(P.light, 'light')],
  ];

  await mkdir(ASSETS_DIR, { recursive: true });
  for (const [rel, svg] of outputs) {
    await writeText(path.join(ROOT, rel), svg);
    console.log(`  ✓ ${rel} (${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
