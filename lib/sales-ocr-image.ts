function drawing(canvas: HTMLCanvasElement) {
  return canvas.getContext("2d", { willReadFrequently: true })!;
}

export function prepareSalesImage(original: HTMLCanvasElement) {
  const { width, height } = original;
  const probe = document.createElement("canvas");
  probe.width = Math.max(1, Math.round(width * Math.min(1, 650 / width)));
  probe.height = Math.max(1, Math.round(height * probe.width / width));
  const ctx = drawing(probe);
  ctx.drawImage(original, 0, 0, probe.width, probe.height);
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
  const dark: [number, number][] = [];
  const histogram = new Uint32Array(256);
  for (let y = 0; y < probe.height; y += 2) {
    for (let x = 0; x < probe.width; x += 2) {
      const i = (y * probe.width + x) * 4;
      const grey = Math.round(.299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2]);
      histogram[grey]++;
      if (grey < 120) dark.push([x, y]);
    }
  }
  const score = (slope: number) => {
    const rows = new Uint32Array(probe.height + 80);
    for (const [x, y] of dark) rows[Math.round(y + x * slope) + 40]++;
    return rows.reduce((total, count) => total + count * count, 0);
  };
  const flat = score(0);
  let angle = 0, best = flat;
  for (const slope of [-.052, -.035, -.017, .017, .035, .052]) {
    const candidate = score(slope);
    if (candidate > best && candidate > flat * 1.12) {
      best = candidate;
      angle = Math.atan(slope);
    }
  }
  const total = histogram.reduce((sum, n) => sum + n, 0);
  let background = 255, seen = 0;
  while (background > 160 && (seen += histogram[background]) < total * .25) background--;
  const canvas = document.createElement("canvas");
  const scale = Math.max(1, Math.min(2, 1450 / Math.max(width, height)));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const out = drawing(canvas);
  out.fillStyle = "white";
  out.fillRect(0, 0, canvas.width, canvas.height);
  out.scale(scale, scale);
  out.translate(width / 2, height / 2);
  out.rotate(angle);
  out.drawImage(original, -width / 2, -height / 2);
  const pixels = out.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grey = .299 * pixels.data[i] + .587 * pixels.data[i + 1] + .114 * pixels.data[i + 2];
    const level = Math.max(0, Math.min(255, (grey - 22) * 255 / Math.max(100, background - 33)));
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = level;
  }
  out.putImageData(pixels, 0, 0);
  probe.width = probe.height = 0;
  return { canvas, rotated: angle !== 0 };
}
