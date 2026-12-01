const PLACEHOLDER = /\{(\w+)\}/g;
const COMPACT_DIGITS = 3;
const COMPACT_UNIT_STEP = 1000;
const COMPACT_UNITS: readonly (readonly [value: number, suffix: string])[] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "k"],
];

export type HudValues = Readonly<Record<string, string | number>>;

export function formatHudText(template: string, values: HudValues): string {
    return template.replace(PLACEHOLDER, (placeholder: string, name: string) =>
        Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : placeholder);
}

export function formatHudLines(lines: readonly string[], values: HudValues): string[] {
    return lines.map(line => formatHudText(line, values));
}

export function formatCompact(num: number): string {
    const abs = Math.abs(num);
    const sign = num < 0 ? "-" : "";
    for (let i = 0; i < COMPACT_UNITS.length; i++) {
        const [value, suffix] = COMPACT_UNITS[i];
        if (abs < value) continue;
        const scaled = Number((abs / value).toPrecision(COMPACT_DIGITS));
        if (scaled >= COMPACT_UNIT_STEP && i > 0) {
            const [nextValue, nextSuffix] = COMPACT_UNITS[i - 1];
            return `${sign}${Number((abs / nextValue).toPrecision(COMPACT_DIGITS))}${nextSuffix}`;
        }
        return `${sign}${scaled}${suffix}`;
    }
    return `${sign}${abs}`;
}
