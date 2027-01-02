import type {NoticeStorage} from "./gpuDeviceLostReload";

export const RELOADED_VERSION_KEY = "jsengine.reloadedForVersion";
export const START_AGAIN_KEY = "jsengine.startAgain";

const START_AGAIN = "yes";

export function reloadOnceForUpdate(version: string, location: Pick<Location, "reload">, storageOrNone: NoticeStorage | undefined): boolean {
    try {
        if (storageOrNone === undefined || storageOrNone.getItem(RELOADED_VERSION_KEY) === version) return false;
        storageOrNone.setItem(RELOADED_VERSION_KEY, version);
        if (storageOrNone.getItem(RELOADED_VERSION_KEY) !== version) return false;
        storageOrNone.setItem(START_AGAIN_KEY, START_AGAIN);
    } catch {
        return false;
    }
    location.reload();
    return true;
}

export function takeStartAgain(storageOrNone: NoticeStorage | undefined): boolean {
    try {
        const startsAgain = storageOrNone?.getItem(START_AGAIN_KEY) === START_AGAIN;
        if (startsAgain) storageOrNone!.removeItem(START_AGAIN_KEY);
        return startsAgain;
    } catch {
        return false;
    }
}
