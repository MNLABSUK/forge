// Mild grade for the exported frames only. The live view stays untouched.

export function gradeFrame(source, dest) {
  const width = source.width;
  const height = source.height;
  if (dest.width !== width) dest.width = width;
  if (dest.height !== height) dest.height = height;
  const context = dest.getContext('2d');
  context.filter = 'contrast(1.06) saturate(1.1)';
  context.drawImage(source, 0, 0, width, height);
  context.filter = 'none';
  const vignette = context.createRadialGradient(
    width / 2,
    height / 2,
    width * 0.28,
    width / 2,
    height / 2,
    width * 0.72,
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'soft-light';
  context.fillStyle = 'rgba(214, 164, 108, 0.16)';
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'source-over';
  return dest;
}
