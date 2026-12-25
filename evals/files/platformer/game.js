// Fox Run - tiny platformer. TODO: replace the coloured rectangles with real art.
const ctx = document.getElementById('c').getContext('2d');
const player = { x: 80, y: 380, w: 96, h: 96, vy: 0 };
const coins = [300, 460, 620].map((x) => ({ x, y: 400, w: 48, h: 48, taken: false }));
const keys = {};
onkeydown = (e) => (keys[e.key] = true);
onkeyup = (e) => (keys[e.key] = false);
function frame() {
  if (keys.ArrowRight) player.x += 4;
  if (keys.ArrowLeft) player.x -= 4;
  if (keys[' '] && player.y >= 380) player.vy = -14;
  player.vy += 0.6; player.y = Math.min(380, player.y + player.vy);
  for (const c of coins) if (Math.abs(c.x - player.x) < 60 && Math.abs(c.y - player.y) < 80) c.taken = true;
  ctx.fillStyle = '#7ec8e3'; ctx.fillRect(0, 0, 960, 540);            // background
  ctx.fillStyle = '#5a3d2b'; ctx.fillRect(0, 476, 960, 64);           // ground
  ctx.fillStyle = 'gold'; for (const c of coins) if (!c.taken) ctx.fillRect(c.x, c.y, c.w, c.h);
  ctx.fillStyle = 'orange'; ctx.fillRect(player.x, player.y, player.w, player.h);
  requestAnimationFrame(frame);
}
frame();
