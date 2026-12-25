// The falling dollar signs. Drawn at 20 frames a second, and stopped when the app is not on screen, to spare the battery.
const canvas = document.getElementById("rain");
const ctx = canvas.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let enabled = true;
let timer = null;
let drops = [];
let sparks = [];
let size = 30;

const resize = () => {
  if (canvas.width === innerWidth && Math.abs(canvas.height - innerHeight) < 120) return;
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  size = Math.min(70, Math.max(30, innerWidth / 15));
  drops = Array.from({ length: Math.ceil(innerWidth / size) }, () => Math.random() * -innerHeight);
  sparks = [];
};

const draw = () => {
  const { width, height } = canvas;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(0, 0, width, height);
  ctx.font = `${size}px monospace`;
  drops = drops.map((y, i) => {
    const x = i * size;
    ctx.fillStyle = y < height * 0.4 ? "rgb(0,255,70)" : y < height * 0.65 ? "rgb(255,140,0)" : "rgb(255,60,20)";
    ctx.fillText("$", x, y);
    if (y > height * 0.66 && y < height) sparks.push({ x, y, life: 1 });
    return y > height && Math.random() > 0.93 ? Math.random() * -100 : y + 22;
  });
  sparks = sparks.filter((spark) => (spark.life -= 0.04) > 0);
  for (const spark of sparks) {
    spark.x += Math.random() * 3 - 1.5;
    spark.y -= 4;
    ctx.fillStyle = `rgba(255,${Math.floor(150 * spark.life)},0,${spark.life})`;
    ctx.fillRect(spark.x, spark.y, 4, 4);
  }
};

const update = () => {
  clearInterval(timer);
  timer = null;
  if (enabled && !calm.matches && !document.hidden) timer = setInterval(draw, 50);
  else if (!document.hidden) ctx.clearRect(0, 0, canvas.width, canvas.height);
};

export const setRain = (on) => {
  enabled = on;
  update();
};
addEventListener("resize", resize);
document.addEventListener("visibilitychange", update);
calm.addEventListener("change", update);
resize();
