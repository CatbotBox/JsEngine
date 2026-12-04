export const CLOSED_FOLDOUTS_STORAGE_KEY = "jsengine.editor.closedComponentFoldouts";

export function closedFoldoutsText(closedTypeNames: ReadonlySet<string>): string {
    return JSON.stringify([...closedTypeNames].sort((a, b) => a.localeCompare(b)));
}

export function parseClosedFoldouts(textOrNull: string | null): string[] {
    if (textOrNull === null) return [];
    try {
        const parsed: unknown = JSON.parse(textOrNull);
        return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === "string") : [];
    } catch {
        return [];
    }
}
