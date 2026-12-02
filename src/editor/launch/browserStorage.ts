import type {KeyValueStorage} from "../model/recentProjects";

export function browserStorageOrUndefined(): KeyValueStorage | undefined {
    try {
        return globalThis.localStorage ?? undefined;
    } catch {
        return undefined;
    }
}
