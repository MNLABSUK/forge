// Longest edge of the enlarged file. Bigger stills are fit down only when the
// result would pass this. A 1920×1080 still at 2× stays 3840×2160.
export const MAX_OUTPUT_EDGE = 4096;

export function outputPlan(width, height, scale) {
  const sourceWidth = Math.max(1, Math.round(width));
  const sourceHeight = Math.max(1, Math.round(height));
  const factor = Math.max(1, Math.round(scale));
  const longEdge = Math.max(sourceWidth, sourceHeight) * factor;
  if (longEdge <= MAX_OUTPUT_EDGE) {
    return {
      inputWidth: sourceWidth,
      inputHeight: sourceHeight,
      outputWidth: sourceWidth * factor,
      outputHeight: sourceHeight * factor,
      reduced: false,
    };
  }
  const fit = MAX_OUTPUT_EDGE / longEdge;
  const inputWidth = Math.max(1, Math.round(sourceWidth * fit));
  const inputHeight = Math.max(1, Math.round(sourceHeight * fit));
  return {
    inputWidth,
    inputHeight,
    outputWidth: inputWidth * factor,
    outputHeight: inputHeight * factor,
    reduced: true,
  };
}

export function planNote(width, height, scale) {
  const plan = outputPlan(width, height, scale);
  const size = `${plan.outputWidth} × ${plan.outputHeight}`;
  if (plan.reduced) {
    return `${width} × ${height}. ${scale}× gives ${size}. Trimmed so the long edge stays at ${MAX_OUTPUT_EDGE}.`;
  }
  return `${width} × ${height}. ${scale}× gives ${size}.`;
}
