const MIN_PIXELS = 655_360;
const MAX_EDGE = 3840;

function roundTo16(pixels: number, round = Math.round): number {
  return round(pixels / 16) * 16;
}

export function fitImageSize(width: number, height: number, maxEdge: number): string {
  const originalLongEdge = Math.max(width, height);
  const ratio = originalLongEdge / Math.min(width, height);

  // Area equals the square of the long edge divided by the aspect ratio.
  const minLongEdge = roundTo16(Math.sqrt(MIN_PIXELS * ratio), Math.ceil);
  const desiredLongEdge = Math.max(originalLongEdge, minLongEdge);
  const longEdge = roundTo16(Math.min(desiredLongEdge, maxEdge, MAX_EDGE), Math.floor);

  const minShortEdge = roundTo16(MIN_PIXELS / longEdge, Math.ceil);
  const shortEdge = Math.max(minShortEdge, roundTo16(longEdge / ratio));

  return width >= height ? `${longEdge}x${shortEdge}` : `${shortEdge}x${longEdge}`;
}
