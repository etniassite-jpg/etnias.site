import { CanvasTexture, SRGBColorSpace } from "three";
import { ADJACENCY, NODE_POS } from "@/lib/game/adugo";

export interface BoardPalette {
  wood: string; grain: string; edge: string; line: string; gold: string;
  ivory: string; ink: string; accent: string; selected: string; light: string;
}

export function readBoardPalette(): BoardPalette {
  const css = getComputedStyle(document.documentElement);
  const value = (name: string) => css.getPropertyValue(`--scene-${name}`).trim();
  return Object.fromEntries(["wood", "grain", "edge", "line", "gold", "ivory", "ink", "accent", "selected", "light"].map(name => [name, value(name)])) as unknown as BoardPalette;
}

function texture(canvas: HTMLCanvasElement) {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function createWoodTexture(p: BoardPalette) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 1280;
  const ctx = canvas.getContext("2d");
  if (!ctx) return texture(canvas);
  ctx.fillStyle = p.wood; ctx.fillRect(0, 0, 1024, 1280);
  // Seeded grain keeps the handmade surface consistent between visits.
  let seed = 17;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  ctx.strokeStyle = p.grain;
  for (let i = 0; i < 1250; i++) {
    const x = random() * 1024;
    ctx.globalAlpha = .04 + random() * .12;
    ctx.lineWidth = .4 + random() * 1.8;
    ctx.beginPath(); ctx.moveTo(x, 0);
    for (let y = 0; y <= 1280; y += 30) ctx.lineTo(x + Math.sin(y / 120 + i) * (2 + random() * 6), y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const point = (idx: number) => ({ x: ((NODE_POS[idx].x - 300) / 100 + 3.1) / 6.2 * 1024, y: ((NODE_POS[idx].y - 340) / 100 + 3.8) / 7.6 * 1280 });
  ctx.strokeStyle = p.line; ctx.lineWidth = 4; ctx.lineCap = "round";
  ADJACENCY.forEach((neighbors, a) => neighbors.forEach(b => {
    if (a >= b) return;
    const start = point(a), end = point(b);
    ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y); ctx.stroke();
  }));
  NODE_POS.forEach((_, index) => {
    const pos = point(index); ctx.beginPath(); ctx.arc(pos.x, pos.y, 6, 0, Math.PI * 2); ctx.fillStyle = p.line; ctx.fill();
  });
  ctx.strokeStyle = p.line; ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 968, 1224); ctx.strokeRect(39, 39, 946, 1202);
  for (let y = 75; y < 1220; y += 44) {
    for (const x of [65, 959]) {
      ctx.beginPath(); ctx.moveTo(x, y - 10); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 10); ctx.lineTo(x - 9, y); ctx.closePath(); ctx.stroke();
    }
  }
  ctx.textAlign = "center"; ctx.fillStyle = p.line;
  ctx.font = "600 24px Georgia"; ctx.fillText("A D U G O", 512, 87);
  ctx.font = "16px Georgia"; ctx.fillText("N I N H O   D O   C A N I N D É", 512, 1194);
  return texture(canvas);
}

export function createTokenTexture(p: BoardPalette, jaguar: boolean) {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return texture(canvas);
  ctx.fillStyle = jaguar ? p.gold : p.ivory; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = p.ink; ctx.lineWidth = 3; ctx.globalAlpha = .55;
  ctx.beginPath(); ctx.arc(128, 128, 111, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.font = "116px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  // Animal emblems sit on solid sculpted playing tokens, not flat sprites.
  ctx.fillText(jaguar ? "🦜" : "🐒", 128, 132);
  if (jaguar) {
    ctx.fillStyle = p.ink;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      ctx.beginPath(); ctx.ellipse(128 + Math.cos(a) * 95, 128 + Math.sin(a) * 95, 4, 6, a, 0, Math.PI * 2); ctx.fill();
    }
  }
  return texture(canvas);
}
