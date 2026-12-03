// Procedural canvas textures — no external image assets needed.
import * as THREE from 'three';

function canvasTexture(size, draw, repeatX = 2, repeatY = 2) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function shade(hex, amount) {
  // amount in [-1, 1]: lighten (>0) or darken (<0)
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = amount < 0 ? 0 : 255;
  const p = Math.abs(amount);
  r = Math.round((t - r) * p + r);
  g = Math.round((t - g) * p + g);
  b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}

// Wood plank floor: horizontal planks with grain lines and per-plank shade variance.
export function makeWoodTexture(baseHex, planks = 6) {
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, s, s);
    const ph = s / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      ctx.fillStyle = shade(baseHex, (Math.random() - 0.5) * 0.22);
      ctx.fillRect(0, y, s, ph);
      // grain streaks
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      for (let gLine = 0; gLine < 7; gLine++) {
        const gy = y + Math.random() * ph;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(s * 0.3, gy + (Math.random() - 0.5) * 6, s * 0.7, gy + (Math.random() - 0.5) * 6, s, gy);
        ctx.stroke();
      }
      // plank gap + staggered butt joint
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, y, s, 2);
      const jointX = ((i * 197) % s);
      ctx.fillRect(jointX, y, 2, ph);
    }
  }, 2, 2);
}

// Ceramic tile floor: square tiles with grout lines and subtle tone variance.
export function makeTileTexture(baseHex, tiles = 4) {
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, s, s);
    const ts = s / tiles;
    for (let i = 0; i < tiles; i++) {
      for (let j = 0; j < tiles; j++) {
        ctx.fillStyle = shade(baseHex, (Math.random() - 0.5) * 0.1);
        ctx.fillRect(i * ts + 2, j * ts + 2, ts - 4, ts - 4);
      }
    }
    ctx.strokeStyle = 'rgba(120,125,130,0.9)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath(); ctx.moveTo(i * ts, 0); ctx.lineTo(i * ts, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * ts); ctx.lineTo(s, i * ts); ctx.stroke();
    }
  }, 3, 3);
}
