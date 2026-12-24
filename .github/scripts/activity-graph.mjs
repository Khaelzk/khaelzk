// Gera profile/activity.svg com as contribuicoes dos ultimos 31 dias.
// Visual baseado no tema one-dark do github-readme-activity-graph, sem depender do site deles.
// Uso: GITHUB_TOKEN=... node activity-graph.mjs <usuario> <arquivo.svg>
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

const DAYS = 31;
const TITLE = "XD";
const COLORS = { text: "#abb2bf", line: "#e5c17c", point: "#e06c75" };
const WIDTH = 1200;
const HEIGHT = 420;
const BOX = { left: 90, right: 1150, top: 80, bottom: 350 };

const round = (n) => Math.round(n * 100) / 100;
const escapeXml = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export async function fetchDays(user, token) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "activity-graph" },
    body: JSON.stringify({
      query: `query($user: String!) { user(login: $user) { contributionsCollection { contributionCalendar {
        weeks { contributionDays { date contributionCount } } } } } }`,
      variables: { user },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}: ${await res.text()}`);
  const { data, errors } = await res.json();
  if (errors?.length) throw new Error(errors.map((e) => e.message).join("; "));
  const days = data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount }))
    .slice(-DAYS);
  if (days.length < DAYS) throw new Error(`Esperava ${DAYS} dias, vieram ${days.length}`);
  return days;
}

// Menor passo "redondo" (1, 2, 5, 10, 20, 50...) que deixa as linhas a pelo menos 25px uma da outra.
export function yScale(max) {
  const maxTicks = Math.floor((BOX.bottom - BOX.top) / 25);
  const top = Math.max(1, max);
  for (let pow = 1; ; pow *= 10) {
    for (const base of [1, 2, 5]) {
      const step = base * pow;
      const ticks = Math.ceil(top / step);
      if (ticks <= maxTicks) return { step, top: ticks * step };
    }
  }
}

// Curva suave que passa pelos pontos sem descer abaixo de zero (cubica monotonica).
function curve(points) {
  const n = points.length;
  const dx = [];
  const slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    slope[i] = (points[i + 1].y - points[i].y) / dx[i];
  }
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${round(points[0].x)},${round(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const [p, q, h] = [points[i], points[i + 1], dx[i] / 3];
    d += `C${[p.x + h, p.y + tangent[i] * h, q.x - h, q.y - tangent[i + 1] * h, q.x, q.y].map(round).join(",")}`;
  }
  return d;
}

export function render(days) {
  const { step, top } = yScale(Math.max(...days.map((d) => d.count)));
  const x = (i) => BOX.left + ((BOX.right - BOX.left) * i) / (days.length - 1);
  const y = (v) => BOX.bottom - ((BOX.bottom - BOX.top) * v) / top;
  const points = days.map((d, i) => ({ x: x(i), y: y(d.count) }));
  const line = curve(points);
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const middleX = (BOX.left + BOX.right) / 2;
  const middleY = (BOX.top + BOX.bottom) / 2;

  const grid = [];
  const labels = [];
  days.forEach((d, i) => {
    grid.push(`<path d="M${round(x(i))},${BOX.top}V${BOX.bottom}"/>`);
    labels.push(`<text x="${round(x(i))}" y="${BOX.bottom + 20}" text-anchor="middle">${Number(d.date.slice(8, 10))}</text>`);
  });
  for (let v = 0; v <= top; v += step) {
    grid.push(`<path d="M${BOX.left},${round(y(v))}H${BOX.right}"/>`);
    labels.push(`<text x="${BOX.left - 10}" y="${round(y(v) + 4.5)}" text-anchor="end">${v}</text>`);
  }
  const dots = days.map(
    (d, i) => `<circle cx="${round(points[i].x)}" cy="${round(points[i].y)}" r="5"><title>${escapeXml(d.date)}: ${d.count}</title></circle>`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" fill="none" role="img" aria-label="${total} contribui&#231;&#245;es nos &#250;ltimos ${days.length} dias">
<style>
text { font: 600 12px 'Segoe UI', Ubuntu, sans-serif; fill: ${COLORS.text}; }
.title { font-size: 20px; }
.grid { stroke: ${COLORS.text}; stroke-opacity: .3; stroke-dasharray: 2px; }
.area { fill: ${COLORS.line}; fill-opacity: .1; }
.line { stroke: ${COLORS.line}; stroke-width: 4px; stroke-dasharray: 1; animation: dash 5s ease-in-out; }
.dots { fill: ${COLORS.point}; animation: show 1s ease-in-out; }
@keyframes dash { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes show { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .line, .dots { animation: none; } }
</style>
<text class="title" x="${WIDTH / 2}" y="40" text-anchor="middle">${escapeXml(TITLE)}</text>
<g class="grid">${grid.join("")}</g>
<path class="area" d="${line}V${BOX.bottom}H${BOX.left}Z"/>
<path class="line" pathLength="1" d="${line}"/>
<g class="dots">${dots.join("")}</g>
<g>${labels.join("")}</g>
<text x="${middleX}" y="${BOX.bottom + 50}" text-anchor="middle">Days</text>
<text x="30" y="${middleY}" text-anchor="middle" transform="rotate(-90 30 ${middleY})">Contributions</text>
</svg>
`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [user, out] = process.argv.slice(2);
  const token = process.env.GITHUB_TOKEN;
  if (!user || !out || !token) throw new Error("Uso: GITHUB_TOKEN=... node activity-graph.mjs <usuario> <arquivo.svg>");
  const svg = render(await fetchDays(user, token));
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, svg);
  console.log(`${out} gerado`);
}
