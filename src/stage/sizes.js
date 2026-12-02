// Mean radii in kilometres. Used only for the True sizes option.
const RADIUS_KM = {
  Sun: 695700,
  Mercury: 2439.4,
  Venus: 6051.84,
  Earth: 6371.01,
  Moon: 1737.4,
  Mars: 3389.5,
  Jupiter: 69911,
  Saturn: 58232,
  Uranus: 25362,
  Neptune: 24622,
  Pluto: 1188.3,
};

// True radii keep real ratios. The Sun is capped so it does not cover the
// inner orbits, and the smallest bodies keep a floor so they stay visible.
// Distances stay on the compressed layout in both modes.
export function displayRadius(name, artistic, mode) {
  if (mode !== 'true' || name === 'Planet Nine') return artistic;
  if (name === 'Sun') return 1.05;
  const ratio = (RADIUS_KM[name] || RADIUS_KM.Earth) / RADIUS_KM.Earth;
  return Math.max(0.032, 0.055 * ratio);
}
