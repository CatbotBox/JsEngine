export type JsonRecord = Readonly<Record<string, unknown>>;

export function jsonRecordOf(data: unknown): JsonRecord | undefined {
    return typeof data === "object" && data !== null && !Array.isArray(data) ? data as JsonRecord : undefined;
}
