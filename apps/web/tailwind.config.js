import colors from 'tailwindcss/colors';
import plugin from 'tailwindcss/plugin';

/**
 * Dark mode by palette, not by `dark:` class.
 *
 * Every screen was written in light colours — about 1,500 `slate-*` classes,
 * 200 `bg-white`, and tints of a handful of accents. Adding a `dark:` twin to
 * each would double the markup and leave every future screen to remember it.
 * Instead those colours are CSS variables, and `<html class="dark">` swaps
 * their values:
 *
 *  - **slate** is turned over: the page (`slate-50`) goes near-black, body text
 *    (`slate-900`) goes near-white, borders and muted text keep their contrast.
 *  - **bg-white** is a "surface", white in light and dark slate in dark. Only
 *    the *background* use: `text-white` on a coloured button stays white.
 *  - **accent tints** — the pale `bg-*-50/100/200` behind chips and active
 *    items, their `text-*-600…900` and their light borders — become deep tints
 *    with light text. The strong middle shades (buttons, `*-500`, `*-600`
 *    backgrounds, `*-700` hovers) are left alone: they read on both.
 *
 * Something that must stay dark in both themes (the camera picture, a modal's
 * backdrop) uses `black` or `neutral`, which are not swapped. Print always uses
 * the light values, so a Tabel never prints white text on white paper.
 */

const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];

/** Which slate shade each slate shade becomes in dark mode. */
const SLATE_IN_DARK = {
  50: '950', 100: '800', 200: '700', 300: '600', 400: '500',
  500: '400', 600: '300', 700: '200', 800: '100', 900: '50', 950: 'white',
};

/** Accents used on screen. Each one's tints are swapped; its strong shades are not. */
const ACCENTS = ['sky', 'rose', 'emerald', 'amber', 'violet', 'red', 'indigo', 'teal', 'orange', 'blue', 'green', 'yellow', 'purple'];
const BG_IN_DARK = { 50: '950', 100: '900', 200: '800' };
const TEXT_IN_DARK = { 600: '400', 700: '300', 800: '200', 900: '100' };
const BORDER_IN_DARK = { 100: '900', 200: '800', 300: '700' };

const rgb = (hex) => {
  // Tailwind writes some colours short (`#fff`); expand them to six digits.
  const raw = hex.replace('#', '');
  const h = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return `${parseInt(h.slice(0, 2), 16)} ${parseInt(h.slice(2, 4), 16)} ${parseInt(h.slice(4, 6), 16)}`;
};
const shade = (name, s) => (s === 'white' ? colors.white : colors[name][s]);
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

function palette() {
  const light = { '--c-surface': rgb(colors.white) };
  const dark = { '--c-surface': rgb(colors.slate[900]) };
  for (const s of SHADES) {
    light[`--c-slate-${s}`] = rgb(colors.slate[s]);
    dark[`--c-slate-${s}`] = rgb(shade('slate', SLATE_IN_DARK[s]));
  }
  for (const a of ACCENTS) {
    for (const [kind, map] of [['bg', BG_IN_DARK], ['text', TEXT_IN_DARK], ['border', BORDER_IN_DARK]]) {
      for (const [s, darkShade] of Object.entries(map)) {
        light[`--c-${a}-${kind}-${s}`] = rgb(colors[a][s]);
        dark[`--c-${a}-${kind}-${s}`] = rgb(colors[a][darkShade]);
      }
    }
  }
  return { light, dark };
}

const accentVars = (kind, map) =>
  Object.fromEntries(ACCENTS.map((a) => [a, Object.fromEntries(Object.keys(map).map((s) => [s, v(`${a}-${kind}-${s}`)]))]));

const { light, dark } = palette();

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  // `dark:` is available for the rare place the palette swap cannot express.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        slate: Object.fromEntries(SHADES.map((s) => [s, v(`slate-${s}`)])),
      },
      backgroundColor: { white: v('surface'), ...accentVars('bg', BG_IN_DARK) },
      gradientColorStops: accentVars('bg', BG_IN_DARK),
      textColor: accentVars('text', TEXT_IN_DARK),
      borderColor: accentVars('border', BORDER_IN_DARK),
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': { ...light, colorScheme: 'light' },
        // Native controls, scrollbars and date pickers follow too.
        '.dark': { ...dark, colorScheme: 'dark' },
        '@media print': { '.dark': { ...light, colorScheme: 'light' } },
      });
    }),
    // Laid out by the width of the box it stands in, not the screen's: the box says
    // `[container-type:inline-size]`, and what is inside uses these. Between a phone and
    // half a laptop screen, then room for two parts side by side. Below 400 px, and in a
    // browser without container queries, neither applies.
    plugin(({ addVariant }) => {
      addVariant('box-mid', '@container (min-width: 25rem)');
      addVariant('box-wide', '@container (min-width: 44rem)');
    }),
  ],
};
