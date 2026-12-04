'use strict';
// Research-only shape for a fixed association. Positions and endpoint speeds are
// inherited from the deployed curve. Only visible flanks supply accelerations.
const sample = (points, time) => {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < time) i++;
  const [a, b] = [points[i - 1], points[i]];
  return a[1] + (b[1] - a[1]) * (time - a[0]) / (b[0] - a[0]);
};

function flankAcceleration(points, departure, sign) {
  if (points.length < 4) return null;
  const anchor = (departure ? points.at(-1) : points[0])[0];
  const intervals = [];
  for (let i = 1; i < points.length && i <= 8; i++) {
    const j = departure ? points.length - i : i;
    const [a, b] = [points[j - 1], points[j]];
    const dt = b[0] - a[0];
    if (!(dt > 0 && dt <= 1.5) || Math.max(Math.abs(a[0] - anchor), Math.abs(b[0] - anchor)) > 3) break;
    intervals.push({time: (a[0] + b[0]) / 2, speed: sign * (b[1] - a[1]) / dt});
  }
  if (intervals.length < 3 || Math.abs(intervals[0].time - intervals.at(-1).time) < 1) return null;
  const slopes = [];
  for (const [i, a] of intervals.entries()) {
    for (const b of intervals.slice(i + 1)) {
      if (Math.abs(b.time - a.time) >= .5) slopes.push((b.speed - a.speed) / (b.time - a.time));
    }
  }
  if (slopes.length < 3) return null;
  slopes.sort((a, b) => a - b);
  const mid = Math.floor(slopes.length / 2);
  const value = (slopes[mid] + slopes[Math.floor((slopes.length - 1) / 2)]) / 2;
  return Number.isFinite(value) && Math.abs(value) <= 3 ? value : null;
}

function differences(values, factor) {
  return values.slice(1).map((v, i) => factor * (v - values[i]));
}

function estimate(points, upstream, downstream, sign) {
  const [t0, x0, v0] = points[0], [t1, x1, v1] = points.at(-1);
  const dt = t1 - t0, dx = sign * (x1 - x0);
  if (!(dt >= 1 && dt <= 12 && dx >= 5 && dx <= 100)) return null;
  const a0 = flankAcceleration(upstream, true, sign);
  const a1 = flankAcceleration(downstream, false, sign);
  if (a0 === null || a1 === null) return null;
  const b1 = v0 * dt / 5, b4 = dx - v1 * dt / 5;
  const control = [0, b1, 2 * b1 + a0 * dt ** 2 / 20, 2 * b4 - dx + a1 * dt ** 2 / 20, b4, dx];
  const velocity = differences(control, 5 / dt), acceleration = differences(velocity, 4 / dt);
  // The derivative curves lie inside the convex hull of their controls.
  if (!velocity.every(v => Number.isFinite(v) && v >= 0 && v <= 35) ||
      !acceleration.every(a => Number.isFinite(a) && Math.abs(a) <= 6)) return null;
  return points.map(([t]) => {
    if (t === t0) return [t, x0];
    if (t === t1) return [t, x1];
    const u = (t - t0) / dt;
    let row = control;
    while (row.length > 1) row = row.slice(1).map((v, i) => (1 - u) * row[i] + u * v);
    return [t, x0 + sign * row[0]];
  });
}

function score(path, upstream, downstream, hidden) {
  if (!hidden.length) return null;
  const alternative = estimate(path.points, upstream, downstream, path.direction === 'eastbound' ? 1 : -1);
  const error = points => hidden.reduce((sum, [t, x]) => sum + Math.abs(sample(points, t) - x), 0) / hidden.length;
  const baseline = error(path.points);
  return {baseline, candidate: alternative ? error(alternative) : baseline, applied: Boolean(alternative)};
}
module.exports = {flankAcceleration, estimate, score};
