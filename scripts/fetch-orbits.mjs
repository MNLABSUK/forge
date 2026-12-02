// One-off. Pulls osculating elements for the epoch below and writes src/data/orbits.json.
// Forge does not call Horizons while it is running.

import fs from 'node:fs';
import path from 'node:path';

const EPOCH = '2026-01-01';
const BODIES = [
  { name: 'Mercury', command: '199', center: '500@10' },
  { name: 'Venus', command: '299', center: '500@10' },
  { name: 'Earth', command: '399', center: '500@10' },
  { name: 'Moon', command: '301', center: '500@399' },
  { name: 'Mars', command: '499', center: '500@10' },
  { name: 'Jupiter', command: '599', center: '500@10' },
  { name: 'Saturn', command: '699', center: '500@10' },
  { name: 'Uranus', command: '799', center: '500@10' },
  { name: 'Neptune', command: '899', center: '500@10' },
  { name: 'Pluto', command: '999', center: '500@10' },
];

const FALLBACK_RADIUS_KM = {
  Mercury: 2439.7,
  Venus: 6051.8,
  Earth: 6371.01,
  Moon: 1737.4,
  Mars: 3389.5,
  Jupiter: 69911,
  Saturn: 58232,
  Uranus: 25362,
  Neptune: 24622,
  Pluto: 1188.3,
};

function grab(block, label) {
  const match = block.match(new RegExp(`(?<![A-Za-z])${label}\\s*=\\s*([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[Ee][+-]?\\d+)?)`));
  if (!match) throw new Error(`Missing ${label}`);
  return Number(match[1]);
}

function parse(text) {
  const parts = text.split('$$SOE');
  if (parts.length < 2) throw new Error('Horizons result had no $$SOE block');
  const block = parts[1].split('$$EOE')[0];
  const radius = text.match(/Vol\.\s*Mean Radius(?:\s*\(km\))?\s*=\s*([\d.]+)/i);
  return {
    a: grab(block, 'A'),
    e: grab(block, 'EC'),
    i: grab(block, 'IN'),
    Omega: grab(block, 'OM'),
    w: grab(block, 'W'),
    M: grab(block, 'MA'),
    periodDays: grab(block, 'PR'),
    radiusKm: radius ? Number(radius[1]) : null,
  };
}

async function pull(body) {
  const params = new URLSearchParams({
    format: 'json',
    COMMAND: body.command,
    EPHEM_TYPE: 'ELEMENTS',
    CENTER: body.center,
    START_TIME: EPOCH,
    STOP_TIME: '2026-01-02',
    STEP_SIZE: '1 d',
    OUT_UNITS: 'AU-D',
  });
  const response = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${params}`);
  if (!response.ok) throw new Error(`${body.name} HTTP ${response.status}`);
  const payload = await response.json();
  if (!payload.result) throw new Error(`${body.name} returned no result`);
  const elements = parse(payload.result);
  if (!elements.radiusKm) elements.radiusKm = FALLBACK_RADIUS_KM[body.name];
  return {
    command: body.command,
    center: body.center,
    ...elements,
  };
}

const bodies = {};
for (const body of BODIES) {
  bodies[body.name] = await pull(body);
  console.log(body.name, bodies[body.name].a, 'AU  M', bodies[body.name].M);
}

const out = {
  epoch: EPOCH,
  units: 'AU and days. Angles are degrees.',
  source: 'NASA/JPL Horizons API, EPHEM_TYPE=ELEMENTS. Saved at build time. Not a live request.',
  bodies,
};

const dest = path.resolve('src/data/orbits.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, `${JSON.stringify(out, null, 2)}\n`);
console.log('wrote', dest);
