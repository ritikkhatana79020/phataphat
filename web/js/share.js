// The picture you send to friends: your scooter in Bandra, what the shift made, and a link that dares them to beat it.
import { rs } from './api.js';
const W = 1080, H = 1920, F = 'Anek, system-ui, sans-serif', BLUE = '#1c3fae', INK = '#11183a', LIME = '#d7f23a';
const text = (x, s, px, wt, max) => { do x.font = `${wt} ${px}px ${F}`; while (x.measureText(s).width > max && (px -= 2) > 18); return px; };
const plate = (x, a, b, w, h, r, line) => { x.fillStyle = BLUE; x.beginPath(); x.roundRect(a, b, w, h, r); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = line; x.beginPath(); x.roundRect(a + line * 1.8, b + line * 1.8, w - line * 3.6, h - line * 3.6, r - line); x.stroke(); };
export const linkTo = id => `${location.origin}/ride?beat=${id}`;
export const dare = r => `I made ${rs(r.total)} in 5 minutes on Phataphat. Beat me!`;

/** photo(w, h) gives back a canvas with the game's own view, that size. */
export async function drawCard(r, name, photo) {
  await Promise.all(['800 200px Anek', '700 60px Anek'].map(f => document.fonts.load(f, 'फ₹A'))); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.drawImage(photo(W, 1180), 0, 0, W, 1180); x.fillStyle = LIME; x.fillRect(0, 1120, W, H - 1120); x.textBaseline = 'alphabetic';
  plate(x, 60, 64, 470, 210, 30, 7); x.fillStyle = '#fff'; x.textAlign = 'center'; text(x, 'फटाफट', 128, 800, 400); x.fillText('फटाफट', 295, 184); x.fillStyle = LIME; text(x, 'Phataphat', 46, 700, 400); x.fillText('Phataphat', 295, 240);
  // the slip, half over the photo
  const top = 900, h = 560; x.save(); x.shadowColor = 'rgba(17,24,58,.35)'; x.shadowBlur = 50; x.shadowOffsetY = 18; x.fillStyle = '#fff'; x.beginPath(); x.moveTo(60, top + 24); x.arcTo(60, top, 84, top, 24); x.lineTo(W - 84, top); x.arcTo(W - 60, top, W - 60, top + 24, 24); x.lineTo(W - 60, top + h); for (let i = 0, n = 32, s = (W - 120) / n; i < n; i++) { x.lineTo(W - 60 - s * (i + .5), top + h + 24); x.lineTo(W - 60 - s * (i + 1), top + h); } x.closePath(); x.fill(); x.restore();
  x.fillStyle = '#5a6285'; text(x, `${name} made`, 52, 650, 860); x.fillText(`${name} made`, W / 2, top + 88); x.fillStyle = INK; text(x, rs(r.total), 250, 800, 860); x.fillText(rs(r.total), W / 2, top + 300);
  x.fillStyle = '#5a6285'; const line = `in 5 minutes, ${r.n} ${r.n === 1 ? 'delivery' : 'deliveries'}`; text(x, line, 52, 650, 860); x.fillText(line, W / 2, top + 372);
  { const px = text(x, r.title, 60, 750, 760), w = x.measureText(r.title).width + 90; x.fillStyle = INK; x.beginPath(); x.roundRect(W / 2 - w / 2, top + 418, w, 100, 50); x.fill(); x.fillStyle = LIME; x.fillText(r.title, W / 2, top + 468 + px * .3); }
  x.fillStyle = INK; text(x, 'Beat me.', 150, 800, 900); x.fillText('Beat me.', W / 2, 1666); text(x, 'x', 50, 650, 900); x.fillText('Deliver Bandra in your browser. Free.', W / 2, 1746);
  text(x, location.host, 54, 750, 900); x.fillText(location.host, W / 2, 1836); return new Promise(ok => c.toBlob(ok, 'image/jpeg', .88));
}
