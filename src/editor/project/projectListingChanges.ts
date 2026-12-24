import type {ProjectEntry} from "./projectFileSystem";

function sameContents(before: ProjectEntry, now: ProjectEntry): boolean {
    if (before.kind !== now.kind) return false;
    return now.kind !== "file" || (before.size === now.size && before.mtimeMs === now.mtimeMs);
}

export function changedPathsBetween(before: readonly ProjectEntry[], now: readonly ProjectEntry[]): string[] {
    const former = new Map(before.map(entry => [entry.path, entry]));
    const paths: string[] = [];
    for (const entry of now) {
        const known = former.get(entry.path);
        former.delete(entry.path);
        if (known === undefined || !sameContents(known, entry)) paths.push(entry.path);
    }
    return [...paths, ...former.keys()].sort();
}
