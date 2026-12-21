#!/usr/bin/env node
/**
 * Genera el banner SVG del perfil de GitHub (tema claro y oscuro):
 *   - assets/banner-dark.svg
 *   - assets/banner-light.svg
 *
 * Uso: node scripts/generate-profile.mjs
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');

const SECTION_TITLE = 'Sobre mí';
const HANDLE = '@RobinsonAG1';
const LOCATION = 'Colombia';
const BADGE_TEXT = 'DESARROLLO DE SOFTWARE · SENA';

const FONT =
  "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Roboto, Arial, sans-serif";

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v) => Number(v.toFixed(2));

const P = {
  dark: {
    cardBg: ['#161512', '#0c0c0b'],
    cardStroke: '#26231d',
    glow: '#e6b34a',
    goldText: ['#f6e3a1', '#d2ad55'],
    badgeBg: '#1c1810',
    badgeStroke: '#3a2f18',
    badgeText: '#e2c675',
    name: '#f4f1ea',
    meta: '#918b7e',
    metaAccent: '#e2c675',
    ring: ['#e8c874', '#6e5526'],
    ringInner: '#13110d',
    ringDash: '#3a2f1b',
    dots: '#3a3226',
    sparkle: '#e2c675',
  },
  light: {
    cardBg: ['#fdfaf3', '#f4ecda'],
    cardStroke: '#e6dcc4',
    glow: '#e6b34a',
    goldText: ['#b8902f', '#8a6a1d'],
    badgeBg: '#f5ebce',
    badgeStroke: '#e6d4a3',
    badgeText: '#84641c',
    name: '#221c13',
    meta: '#7b705c',
    metaAccent: '#84641c',
    ring: ['#c29a3c', '#e6c87a'],
    ringInner: '#fffdf8',
    ringDash: '#d9c79c',
    dots: '#e3d8c1',
    sparkle: '#b08a2f',
  },
};

/* ------------------------------------------------------------------ */
/* Piezas SVG                                                          */
/* ------------------------------------------------------------------ */

function flamePaths({ gradientId }) {
  return `
    <path d="M12.9 1.6c.2 3.1 1.4 5.3 3.2 7.2 1.7 1.8 3.2 3.8 3.2 6.7 0 4.1-3.3 7.3-7.3 7.3s-7.3-3.2-7.3-7.3c0-2.3.9-4.2 2.3-5.7.4 1.4 1.1 2.4 2 3 .1-4.5 1.4-8.4 3.9-11.2z" fill="url(#${gradientId}-outer)"/>
    <path d="M12.5 11.2c1.2 1.8 2.7 2.9 2.7 5 0 1.7-1.4 3.1-3.1 3.1s-3.1-1.4-3.1-3.1c0-1.6.9-2.7 1.9-3.6.3.8.8 1.3 1.4 1.6 0-1-.1-2 .2-3z" fill="url(#${gradientId}-inner)"/>`;
}

function flameAt(cx, cy, size, gradientId) {
  const scale = size / 24;
  return `<g transform="translate(${n(cx - 12 * scale)} ${n(cy - 12 * scale)}) scale(${n(scale)})">${flamePaths({ gradientId })}</g>`;
}

function flameDefs(id) {
  return `
    <linearGradient id="${id}-outer" x1="0" y1="1" x2="0.55" y2="0">
      <stop offset="0" stop-color="#ff5a1f"/>
      <stop offset="0.45" stop-color="#ff8a1e"/>
      <stop offset="1" stop-color="#ffc93c"/>
    </linearGradient>
    <linearGradient id="${id}-inner" x1="0" y1="1" x2="0.4" y2="0">
      <stop offset="0" stop-color="#ffd24a"/>
      <stop offset="1" stop-color="#fff3b0"/>
    </linearGradient>`;
}

function sparkle(cx, cy, r, color, opacity) {
  return `<path d="M${cx} ${cy - r} Q${cx + r * 0.18} ${cy - r * 0.18} ${cx + r} ${cy} Q${cx + r * 0.18} ${cy + r * 0.18} ${cx} ${cy + r} Q${cx - r * 0.18} ${cy + r * 0.18} ${cx - r} ${cy} Q${cx - r * 0.18} ${cy - r * 0.18} ${cx} ${cy - r}Z" fill="${color}" opacity="${opacity}"/>`;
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

  const badgeW = 332;
  const badgeH = 34;
  const badgeX = 70;
  const badgeY = 58;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(SECTION_TITLE)} — ${esc(HANDLE)}">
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
    <clipPath id="${id('card')}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12"/>
    </clipPath>
    ${flameDefs(id('flame'))}
  </defs>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="url(#${id('bg')})" stroke="${pal.cardStroke}" stroke-width="1.5"/>
  <g clip-path="url(#${id('card')})">
    <rect x="${cx - 300}" y="16" width="560" height="268" rx="22" fill="url(#${id('dots')})" opacity="0.55"/>
    <circle cx="${cx}" cy="${cy}" r="250" fill="url(#${id('glow')})"/>
  </g>

  <!-- insignia -->
  <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="${badgeH / 2}" fill="${pal.badgeBg}" stroke="${pal.badgeStroke}" stroke-width="1.2"/>
  <text x="${badgeX + badgeW / 2}" y="${badgeY + 22}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" letter-spacing="1.6" fill="${pal.badgeText}">${esc(BADGE_TEXT)}</text>

  <!-- nombre -->
  <text x="68" y="176" font-family="${FONT}" font-size="72" font-weight="800" fill="${pal.name}" letter-spacing="-1.6">Sobre<tspan fill="url(#${id('gold')})"> mí</tspan></text>

  <!-- línea decorativa -->
  <rect x="72" y="198" width="64" height="3" rx="1.5" fill="url(#${id('gold')})"/>

  <!-- ubicación y usuario -->
  <text x="72" y="238" font-family="${FONT}" font-size="17.5" font-weight="600" fill="${pal.meta}" letter-spacing="0.2"><tspan fill="${pal.metaAccent}">${esc(HANDLE)}</tspan>  ·  ${esc(LOCATION)}</text>

  <!-- emblema -->
  <circle cx="${cx}" cy="${cy}" r="94" fill="${pal.ringInner}" stroke="url(#${id('ring')})" stroke-width="1.8"/>
  <circle cx="${cx}" cy="${cy}" r="78" fill="none" stroke="${pal.ringDash}" stroke-width="1.6" stroke-dasharray="2 8" stroke-linecap="round"/>
  ${flameAt(cx, cy, 68, id('flame'))}

  <!-- destellos -->
  ${sparkle(cx - 132, cy - 66, 9, pal.sparkle, 0.9)}
  ${sparkle(cx + 116, cy - 82, 6, pal.sparkle, 0.65)}
  ${sparkle(cx + 128, cy + 70, 8, pal.sparkle, 0.75)}
  ${sparkle(cx - 118, cy + 86, 5, pal.sparkle, 0.55)}
</svg>
`;
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  const outputs = [
    ['assets/banner-dark.svg', renderBanner(P.dark, 'dark')],
    ['assets/banner-light.svg', renderBanner(P.light, 'light')],
  ];
  await mkdir(ASSETS_DIR, { recursive: true });
  for (const [rel, svg] of outputs) {
    await writeFile(path.join(ROOT, rel), svg, 'utf8');
    console.log(`  ✓ ${rel} (${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
