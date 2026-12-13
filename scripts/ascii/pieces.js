/*
 * Peças ASCII próprias no formato da ascii-magic-art (meta + create() -> draw(t)).
 * Ao contrário das peças prontas, estas recebem cols/rows na hora,
 * para preencher a tela inteira em qualquer resolução.
 */
import { Grid, palette, gradient, KEYS, TAU } from "../../vendor/ascii-magic-art/lib/kit.js";

/* Paleta única do site: preto -> cinza -> branco. */
const GREYS = gradient(["#050505", "#161616", "#2c2c2c", "#4a4a4a", "#767676", "#a9a9a9", "#d6d6d6", "#ffffff"], 24);
const PAL = palette(GREYS);
const key = (v) => KEYS[Math.max(0, Math.min(GREYS.length - 1, Math.round(v * (GREYS.length - 1))))];

/* Altura / largura de uma célula de texto no player da biblioteca (1 / CELL_W). */
const CELL = 1 / 0.602;

const hash = (x, y, s) => {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/* ─────────────────────────────────────────────────────────────────────────────
 * pulse-rings: círculos concêntricos que pulsam do centro, como um sonar.
 * state.energy (0..1) acelera e intensifica os pulsos; state.done dispara o
 * último "flash" que preenche a tela antes da revelação.
 * ──────────────────────────────────────────────────────────────────────────── */
export function pulseRings(cols, rows, state = { energy: 0 }) {
  const RAMP = " .·:-=+*#%@";
  const meta = { slug: "pulse-rings", name: "Pulse Rings", cols, rows, fps: 30, palette: PAL };

  function create() {
    const g = new Grid(cols, rows);
    const cx = cols / 2, cy = rows / 2;
    const maxR = Math.hypot(cx, cy * CELL);
    // pulsos nascem por "fase" acumulada, assim a energia muda a cadência sem saltos
    let phase = 0, born = 0, lastT = 0;
    let births = [];

    return (t) => {
      const e = state.energy ?? 0;
      const dt = Math.max(0, Math.min(0.1, t - lastT));
      lastT = t;
      const rate = 0.9 + e * 2.6; // pulsos por segundo
      phase += dt * rate;
      while (phase >= born) { births.push(t); born++; }
      const speed = maxR * (0.32 + e * 0.5); // células por segundo
      const life = (maxR / speed) * 1.05;

      g.clear();
      births = births.filter((b) => t - b < life);
      const live = births.map((b) => t - b);
      const flash = state.flash ? Math.min(1, state.flash) : 0;

      for (let y = 0; y < rows; y++) {
        const dy = (y + 0.5 - cy) * CELL;
        for (let x = 0; x < cols; x++) {
          const dx = x + 0.5 - cx;
          const d = Math.hypot(dx, dy);
          let v = 0;
          for (const age of live) {
            const u = d - age * speed;
            const w = 1.4 + age * 0.9;
            v += Math.exp(-((u / w) ** 2)) * (1 - age / life) ** 1.4;
          }
          // anéis fixos de radar, bem apagados
          const grid = Math.abs(((d + 0.5) % 9) - 0.5) < 0.35 && hash(x, y, 7) > 0.55 ? 0.12 : 0;
          // núcleo que "respira"
          const core = Math.max(0, 1 - d / (2.4 + Math.sin(t * TAU * rate) * 0.8 + e * 2));
          // ruído de interferência
          const noise = hash(x, y, Math.floor(t * 12)) < 0.006 + e * 0.01 ? 0.35 : 0;
          v = Math.min(1, Math.max(v * (0.75 + e * 0.35), grid, core, noise) + flash * (1 - d / maxR));
          if (v < 0.06) continue;
          g.set(x, y, RAMP[Math.min(RAMP.length - 1, Math.floor(v * RAMP.length))], key(0.18 + v * 0.82));
        }
      }
      return g.frame();
    };
  }
  return { meta, default: create };
}

/* ─────────────────────────────────────────────────────────────────────────────
 * grey-rain: chuva digital (estilo Matrix) em tons de cinza, cabeça branca.
 * Interativa: em volta do ponteiro abre um "guarda-chuva" redondo. As letras
 * que cairiam dentro dele escorregam para a borda (comprimidas, sem pular de
 * coluna em coluna) e acendem ali; o raio cresce um pouco com a velocidade do
 * mouse e tudo é suavizado (state.mx / state.my em 0..1 do host, state.active).
 * ──────────────────────────────────────────────────────────────────────────── */
export function greyRain(cols, rows, { density = 0.55, seed = 3, state = null } = {}) {
  // só ASCII: glifos japoneses ficam largos em várias fontes mono e quebram a grade
  const ASCII = "01<>=+*:;|/\\[]{}#$%&7395ZXCVBNMQWERTYUIOPLKJHGFDSA";
  const meta = { slug: "grey-rain", name: "Grey Rain", cols, rows, fps: 30, palette: PAL };
  const BASE_R = Math.max(3, Math.min(5.5, cols / 32)); // raio em colunas (área pequena em volta do mouse)
  const REACH = 1.3;                                    // até onde a borda empurra (× raio)

  function create() {
    const g = new Grid(cols, rows);
    let s = seed;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const drops = [];
    for (let x = 0; x < cols; x++) {
      if (r() > density) continue;
      drops.push({ x, speed: 5 + r() * 16, len: 6 + Math.floor(r() * 22), off: r() * 300, gap: Math.floor(r() * rows) });
    }
    const glyph = (x, y, k) => ASCII[Math.floor(hash(x, y, k) * ASCII.length)];
    const smooth = (t) => t * t * (3 - 2 * t);

    let px = cols / 2, py = rows / 2, lx = px, ly = py;
    let power = 0, speed = 0, lastT = 0, seen = false;

    return (t) => {
      const dt = Math.min(0.1, Math.max(0.001, t - lastT));
      lastT = t;
      if (state) {
        const tx = state.mx * cols, ty = state.my * rows;
        if (!seen && state.active) { px = lx = tx; py = ly = ty; seen = true; }
        const k = 1 - Math.exp(-dt * 11);
        px += (tx - px) * k;
        py += (ty - py) * k;
        // velocidade em colunas/s, suavizada (o raio "respira" com o movimento)
        const v = Math.hypot(px - lx, (py - ly) * CELL) / dt;
        speed += (v - speed) * (1 - Math.exp(-dt * 6));
        lx = px; ly = py;
        power += ((state.active ? 1 : 0) - power) * (1 - Math.exp(-dt * (state.active ? 5 : 2.5)));
      }
      const live = power > 0.01;
      const R = BASE_R * (1 + Math.min(0.3, speed * 0.012)) * (0.6 + 0.4 * power);

      g.clear();
      for (const d of drops) {
        const span = rows + d.len + d.gap;
        const hy = Math.floor((t * d.speed + d.off) % span);
        for (let i = 0; i < d.len; i++) {
          const y = hy - i;
          if (y < 0 || y >= rows) continue;
          const f = 1 - i / d.len;
          let x = d.x, lift = 0;
          if (live) {
            const dy = (y + 0.5 - py) * CELL;
            if (Math.abs(dy) < R) {
              const half = Math.sqrt(R * R - dy * dy);        // meia-largura do círculo nesta linha
              const dx = d.x + 0.5 - px;
              const u = Math.abs(dx) / half;                  // 0 no centro, 1 na borda
              if (u < REACH) {
                // [0, REACH] -> [1, REACH]: quem está dentro vai para a borda, comprimido
                const target = 1 + (REACH - 1) * smooth(u / REACH);
                const nu = u + (target - u) * power;
                const side = Math.abs(dx) < 0.25 ? (hash(d.x, 0, 1) < 0.5 ? -1 : 1) : Math.sign(dx);
                x = Math.round(px - 0.5 + side * nu * half);
                lift = Math.max(0, 1 - Math.abs(nu - 1) / (REACH - 1)) * 0.6 * power; // borda acesa
              }
            }
          }
          const k = Math.floor(t * (i === 0 ? 16 : 2)) + i * 3 + (lift > 0.25 ? Math.floor(t * 14) : 0);
          g.set(x, y, glyph(d.x, y, k), i === 0 ? key(1) : key(Math.min(1, 0.1 + f * 0.55 + lift)));
        }
      }
      return g.frame();
    };
  }
  return { meta, default: create };
}
