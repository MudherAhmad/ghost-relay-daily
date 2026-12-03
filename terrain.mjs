const PALETTES = [
  { sky: "#416e70", water: "#194048", light: "#adcba9", shore: "#264f49", depth: "#173932", ink: "#0f2929" },
  { sky: "#8f6556", water: "#473a46", light: "#e5ba8b", shore: "#624746", depth: "#44313c", ink: "#2b2535" },
  { sky: "#62627e", water: "#322f55", light: "#cbc2e0", shore: "#454765", depth: "#323451", ink: "#232b45" }
];

function ridge(ctx, x, top, width, height, color, reflection, noise) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x + width, top);
  for (let i = 12; i >= 0; i--) {
    const sweep = Math.sin(i / 12 * Math.PI) * .55 + noise() * .45;
    ctx.lineTo(x + width * i / 12, top + reflection * (height * sweep + 6));
  }
  ctx.closePath();
  ctx.fill();
}

function paintStation(ctx, x, width, index, edition) {
  const palette = PALETTES[index];
  const top = 58;
  const bottom = 347;
  let seed = (Number(edition?.replaceAll("-", "")) || 20261128) + 71 * index;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, top, width, bottom - top);
  ctx.clip();

  const gradient = ctx.createLinearGradient(x, top, x + width * .4, bottom);
  gradient.addColorStop(0, palette.sky);
  gradient.addColorStop(.59, palette.water);
  gradient.addColorStop(1, palette.ink);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, top, width, bottom - top);

  const glow = ctx.createRadialGradient(x + 185, 140, 3, x + 181, 127, 172);
  glow.addColorStop(0, palette.light + "80");
  glow.addColorStop(1, palette.light + "00");
  ctx.fillStyle = glow;
  ctx.fillRect(x, top, width, bottom - top);

  ridge(ctx, x, top, width, 86, palette.shore, 1, noise);
  ridge(ctx, x, top, width, 55, palette.depth, 1, noise);
  ridge(ctx, x, top, width, 28, palette.ink, 1, noise);
  ridge(ctx, x, bottom, width, 87, palette.shore, -1, noise);
  ridge(ctx, x, bottom, width, 54, palette.depth, -1, noise);
  ridge(ctx, x, bottom, width, 31, palette.ink, -1, noise);

  for (let i = 0; i < 145; i++) {
    const px = x + noise() * width;
    const py = 86 + noise() * 242;
    const length = 2 + noise() * 28;
    ctx.fillStyle = palette.light + (i % 7 === 0 ? "48" : "20");
    ctx.fillRect(px, py, length, i % 7 === 0 ? 1.4 : .8);
  }
  ctx.restore();
}

export function paintTerrain(canvas, leftOf, width, edition, illustration) {
  const ctx = canvas.getContext("2d");
  const base = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  base.addColorStop(0, "#142d2a");
  base.addColorStop(.56, "#232d32");
  base.addColorStop(1, "#26263b");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (illustration?.naturalWidth) {
    ctx.drawImage(illustration, 0, 0, canvas.width, canvas.height);
    const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
    shade.addColorStop(0, "#0b2031cc");
    shade.addColorStop(.24, "#0b203140");
    shade.addColorStop(.72, "#06182660");
    shade.addColorStop(1, "#071926c9");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  for (let index = 0; index < PALETTES.length; index++) {
    const x = leftOf(index);
    if (illustration?.naturalWidth) {
      ctx.fillStyle = ["#041d2728", "#613d2b24", "#4027652b"][index];
      ctx.fillRect(x, 58, width, 289);
    } else {
      paintStation(ctx, x, width, index, edition);
    }
    ctx.strokeStyle = "#d1e5d054";
    ctx.strokeRect(x + .5, 58.5, width - 1, 288);
  }
}
