// Keplerian position in the Forge scene.
// Horizons elements use an ecliptic frame with +z north.
// Forge is y-up: scene (x, y, z) = ecliptic (x, z, -y).
// Checked: zero angles and M = 0 sit on +X. M = 90° sits on -Z.
// Inclination 90° and M = 90° sits on +Y.

const DEG = Math.PI / 180;

export function solveEccentric(meanAnomaly, eccentricity) {
  let eccentric = meanAnomaly;
  for (let i = 0; i < 16; i += 1) {
    const error = eccentric - eccentricity * Math.sin(eccentric) - meanAnomaly;
    const slope = 1 - eccentricity * Math.cos(eccentric);
    eccentric -= error / slope;
  }
  return eccentric;
}

export function radiansElements(body) {
  return {
    ...body,
    i: body.i * DEG,
    Omega: body.Omega * DEG,
    w: body.w * DEG,
    M: body.M * DEG,
  };
}

// meanAnomaly is radians. el.i, el.Omega and el.w are radians. el.a is AU.
export function keplerPosition(el, meanAnomaly) {
  const eccentricity = el.e;
  const eccentric = solveEccentric(meanAnomaly, eccentricity);
  const cosE = Math.cos(eccentric);
  const sinE = Math.sin(eccentric);
  const radius = el.a * (1 - eccentricity * cosE);
  const cosNu = (cosE - eccentricity) / (1 - eccentricity * cosE);
  const sinNu = (Math.sqrt(1 - eccentricity * eccentricity) * sinE) / (1 - eccentricity * cosE);
  const x = radius * cosNu;
  const y = radius * sinNu;
  const cosO = Math.cos(el.Omega);
  const sinO = Math.sin(el.Omega);
  const cosW = Math.cos(el.w);
  const sinW = Math.sin(el.w);
  const cosI = Math.cos(el.i);
  const sinI = Math.sin(el.i);
  const eclipticX = (cosO * cosW - sinO * sinW * cosI) * x + (-cosO * sinW - sinO * cosW * cosI) * y;
  const eclipticY = (sinO * cosW + cosO * sinW * cosI) * x + (-sinO * sinW + cosO * cosW * cosI) * y;
  const eclipticZ = (sinW * sinI) * x + (cosW * sinI) * y;
  return [eclipticX, eclipticZ, -eclipticY];
}
