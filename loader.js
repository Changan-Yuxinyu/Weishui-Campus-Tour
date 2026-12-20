const stagedGeometry = new Map();
async function fetchAsset(id) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(assetUrls[id], {
        signal: AbortSignal.timeout(45000),
      });
      if (!r.ok) throw Error(id + " HTTP " + r.status);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (i >= 1) throw e;
    }
  }
}
async function readAsset(id) {
  if (!stagedGeometry.has(id)) return fetchAsset(id);
  const result = await stagedGeometry.get(id);
  stagedGeometry.delete(id);
  if (result instanceof Error) throw result;
  return result;
}
// Prioritize blocks intersecting the library plaza and the opening camera.
// Keep insertion and GPU restoration order identical to the offline version.
function scheduleGeometry(items) {
  let first = 0;
  const jobs = Array.from(
    document.querySelectorAll("script[data-last]"),
    (el) => {
      const end = +el.dataset.last;
      let score = Infinity;
      for (; first <= end; first++) {
        const { c, r, t, g } = items[first];
        if (!["hero", "outside", "wall", "roof", "floor"].includes(g)) continue;
        for (const [x = 0, y = 0, z = 0, a = 0, sx = 1, sy = 1] of t) {
          const X = x + c[0] * sx * Math.cos(a) - c[1] * sy * Math.sin(a);
          const Y = y + c[0] * sx * Math.sin(a) + c[1] * sy * Math.cos(a);
          score = Math.min(
            score,
            Math.max(
              0,
              Math.min(
                Math.hypot(X - 92, Y + 145.5),
                Math.hypot(X + 3, Y - 107),
              ) -
                r * Math.max(sx, sy),
            ),
          );
        }
      }
      let resolve;
      stagedGeometry.set(el.id, new Promise((done) => (resolve = done)));
      return { id: el.id, score, resolve };
    },
  ).sort((a, b) => a.score - b.score);
  async function pump() {
    while (jobs.length) {
      const job = jobs.shift();
      try {
        job.resolve(await fetchAsset(job.id));
      } catch (e) {
        job.resolve(e);
      }
    }
  }
  for (let i = 0; i < 5; i++) pump();
}
