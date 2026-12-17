export type BlueprintTraceValue = number | boolean | string | null | readonly number[];

interface SourcedAsset {
    readonly sourcePath?: unknown;
}

const UNNAMED_OBJECT = "object";

function isNumberList(value: object): value is ArrayLike<number> {
    if (ArrayBuffer.isView(value)) return !(value instanceof DataView);
    return Array.isArray(value) && value.every(each => typeof each === "number");
}

function objectLabel(value: object): string {
    const sourcePath = (value as SourcedAsset).sourcePath;
    if (typeof sourcePath === "string") return sourcePath;
    return value.constructor?.name ?? UNNAMED_OBJECT;
}

export function plainTraceValue(value: unknown): BlueprintTraceValue {
    switch (typeof value) {
        case "number":
        case "boolean":
        case "string":
            return value;
        case "bigint":
            return String(value);
        case "object":
            if (value === null) return null;
            return isNumberList(value) ? Array.from(value) : objectLabel(value);
        default:
            return null;
    }
}
