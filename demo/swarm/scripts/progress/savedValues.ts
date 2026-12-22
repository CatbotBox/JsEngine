const LOWEST_COUNT = 0;

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= LOWEST_COUNT;
}

export function isTextList(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}
