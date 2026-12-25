const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const GROUND = 460;
const SPEED = 240; // px per second

const player = { x: 180, y: GROUND, width: 96, height: 96, vy: 0 };
let camera = 0;
let last = performance.now();

addEventListener("keydown", (event) => {
  if (event.code === "Space" && player.y === GROUND) player.vy = -720;
});

function update(dt) {
  camera += SPEED * dt;
  player.vy += 1800 * dt;
  player.y = Math.min(GROUND, player.y + player.vy * dt);
  if (player.y === GROUND) player.vy = 0;
}

function draw() {
  // TODO: real background with depth
  ctx.fillStyle = "#1b2145";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#2c3566";
  for (let i = -1; i < 5; i += 1) {
    ctx.fillRect(i * 320 - ((camera * 0.3) % 320), 260, 200, 200);
  }
  ctx.fillStyle = "#0d1026";
  ctx.fillRect(0, GROUND, canvas.width, canvas.height - GROUND);

  // TODO: robot with a run animation. player.x, player.y is between its feet.
  ctx.fillStyle = "#ff5fa2";
  ctx.fillRect(player.x - player.width / 2, player.y - player.height, player.width, player.height);
}

function loop(now) {
  update(Math.min(0.05, (now - last) / 1000));
  last = now;
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
