const TILE = 64;
// g: grass, d: dirt path
const MAP = [
  "gggggggggggg",
  "ggddddgggggg",
  "ggdggddddggg",
  "ggdggggggdgg",
  "ggdddggggdgg",
  "ggggdddddddg",
  "gggggggggddg",
  "gggggggggggg",
];
const COLORS = { g: "#6aa84f", d: "#b08050" };

const ctx = document.getElementById("map").getContext("2d");
MAP.forEach((row, y) => {
  [...row].forEach((cell, x) => {
    ctx.fillStyle = COLORS[cell];
    ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
  });
});
