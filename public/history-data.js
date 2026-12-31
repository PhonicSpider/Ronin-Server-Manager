// The sums behind the History tab's charts.

export function runs(points, step, key) {
    const all = [];
    let run = [];
    let last = null;
    for (const point of points) {
        const time = Date.parse(point.at);
        if (run.length && (point[key] === null || time - last > step * 1500)) { all.push(run); run = []; }
        if (point[key] !== null) run.push({ time, value: point[key] });
        last = time;
    }
    if (run.length) all.push(run);
    return all;
}

export function offSpans(points, step) {
    const spans = [];
    for (let index = 1; index < points.length; index++) {
        const from = Date.parse(points[index - 1].at);
        const to = Date.parse(points[index].at);
        if (to - from > step * 1500) spans.push({ from, to });
    }
    return spans;
}

export function roundTop(largest) {
    if (largest <= 2) return 2;
    const unit = 10 ** Math.floor(Math.log10(largest));
    return [1, 2, 4, 5, 10].map(factor => factor * unit).find(top => top >= largest);
}

export function duration(seconds) {
    const whole = Math.round(seconds);
    if (whole >= 3600) return `${Math.floor(whole / 3600)} h ${String(Math.floor(whole % 3600 / 60)).padStart(2, '0')} m`;
    return whole >= 60 ? `${Math.floor(whole / 60)} m ${String(whole % 60).padStart(2, '0')} s` : `${whole} s`;
}

export function bytes(size) {
    if (size === null || size === undefined) return 'unknown';
    if (size >= 1024 ** 3) return `${(size / 1024 ** 3).toFixed(size >= 10 * 1024 ** 3 ? 0 : 1)} GB`;
    return `${Math.round(size / 1024 ** 2)} MB`;
}
