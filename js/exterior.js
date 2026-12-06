// A painted view that sits just behind the back-wall window and changes
// with the lighting preset. One canvas, no image files. MeshBasicMaterial
// so the outdoor view stays readable when the room itself is dark.
import * as THREE from 'three';

const MOODS = {
  day: {
    skyTop: '#6eafdf', skyMid: '#b7d9f0', skyHorizon: '#f3f7fb',
    ground: '#7f9a62', hill: '#4f6b45', hillFar: '#8eaa78',
    orb: '#fff6d4', glow: 'rgba(255, 236, 170, 0.55)', stars: false, clouds: true,
  },
  sunset: {
    skyTop: '#2c3f86', skyMid: '#e07a4a', skyHorizon: '#ffc48a',
    ground: '#6a5040', hill: '#3d2a28', hillFar: '#a86448',
    orb: '#ffe0b8', glow: 'rgba(255, 150, 70, 0.62)', stars: false, clouds: true,
  },
  night: {
    skyTop: '#070d1c', skyMid: '#152844', skyHorizon: '#243e66',
    ground: '#141c28', hill: '#0d141c', hillFar: '#1d2c40',
    orb: '#f7f8ff', glow: 'rgba(190, 206, 255, 0.28)', stars: true, clouds: false,
  },
  haunted: {
    skyTop: '#100818', skyMid: '#2a1848', skyHorizon: '#4a3068',
    ground: '#161018', hill: '#100c14', hillFar: '#2a2038',
    orb: '#f4eeff', glow: 'rgba(176, 146, 255, 0.4)', stars: true, clouds: false,
  },
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(ctx, w, h, key) {
  const m = MOODS[key] || MOODS.day;
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, m.skyTop);
  sky.addColorStop(0.55, m.skyMid);
  sky.addColorStop(1, m.skyHorizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = m.ground;
  ctx.fillRect(0, h * 0.60, w, h * 0.40);

  if (m.stars) {
    const rand = rng(key === 'haunted' ? 11 : 7);
    for (let i = 0; i < 70; i++) {
      const x = rand() * w;
      const y = rand() * h * 0.5;
      const r = rand() * 1.3 + 0.4;
      ctx.globalAlpha = 0.35 + rand() * 0.65;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Sun or moon, placed where the window usually looks (right of center).
  const ox = w * 0.68;
  const oy = h * (key === 'sunset' ? 0.40 : 0.24);
  const glow = ctx.createRadialGradient(ox, oy, 8, ox, oy, key === 'sunset' ? 150 : 90);
  glow.addColorStop(0, m.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(ox - 180, oy - 180, 360, 360);
  ctx.fillStyle = m.orb;
  ctx.beginPath();
  ctx.arc(ox, oy, key === 'night' || key === 'haunted' ? 16 : 22, 0, Math.PI * 2);
  ctx.fill();
  if (key === 'night' || key === 'haunted') {
    ctx.fillStyle = m.skyMid;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(ox - 7, oy - 4, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (m.clouds) {
    const rand = rng(3);
    ctx.fillStyle = key === 'sunset' ? 'rgba(255,220,190,0.45)' : 'rgba(255,255,255,0.72)';
    for (let i = 0; i < 5; i++) {
      const x = rand() * w;
      const y = h * (0.12 + rand() * 0.22);
      const rw = 50 + rand() * 70;
      ctx.beginPath();
      ctx.ellipse(x, y, rw, 14 + rand() * 8, 0, 0, Math.PI * 2);
      ctx.ellipse(x + rw * 0.4, y + 4, rw * 0.6, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Two hill bands across the full width, so an angled view still has a horizon.
  function hills(color, base, amp, step) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      const y = base - Math.sin(x * step) * amp - Math.sin(x * step * 2.3) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }
  hills(m.hillFar, h * 0.60, 18, 0.012);
  hills(m.hill, h * 0.70, 26, 0.009);

  // One tree, right of the window's usual view, so the opening is not only sky.
  const tx = w * 0.82;
  const groundY = h * 0.66;
  ctx.fillStyle = key === 'day' ? '#2f4a30' : key === 'sunset' ? '#2a2420' : '#101418';
  ctx.fillRect(tx, groundY - 70, 6, 70);
  ctx.beginPath();
  ctx.moveTo(tx - 28, groundY - 40);
  ctx.lineTo(tx + 3, groundY - 120);
  ctx.lineTo(tx + 34, groundY - 40);
  ctx.closePath();
  ctx.fill();
}

export function createExterior() {
  const canvas = document.createElement('canvas');
  // Matches the plane's aspect (3.4 m × 2.6 m) so the painting is not stretched.
  canvas.width = 1024;
  canvas.height = 784;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  // Inset from the back wall's outer corners (the wall spans x = -3..3,
  // y = 0..2.8). A plane that reaches those corners peeks out beside the
  // wall from the default camera. This one stays behind the window:
  // x = -1.0..2.4, y = -0.15..2.45.
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.6), mat);
  mesh.position.set(0.7, 1.15, -3.15);
  mesh.userData.exterior = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  function setMood(key) {
    paint(ctx, canvas.width, canvas.height, key);
    tex.needsUpdate = true;
  }
  setMood('day');
  return { mesh, setMood, canvas };
}
