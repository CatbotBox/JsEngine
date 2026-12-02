import {isSaveDataKey} from "./saveDataKeys";
import {saveFolderNameOf} from "./saveFolderName";

export const DESKTOP_APP_PROTOCOL = "app:";
export const DESKTOP_SAVE_DATA_PATH = "/__save/";

export interface DesktopSaveDataRoute {
    readonly gameFolder: string;
    readonly key: string | undefined;
}

export interface DesktopSaveDataListing {
    readonly directory: string;
    readonly documents: Readonly<Record<string, string>>;
}

const PATH_SEPARATOR = "/";
const ROUTE_SEGMENTS = 2;

export function desktopSaveDataUrl(gameFolder: string, key: string = ""): string {
    return `${DESKTOP_SAVE_DATA_PATH}${encodeURIComponent(gameFolder)}${PATH_SEPARATOR}${encodeURIComponent(key)}`;
}

export function isDesktopSaveDataPath(pathname: string): boolean {
    return pathname.startsWith(DESKTOP_SAVE_DATA_PATH);
}

function decodedSegment(segment: string): string | undefined {
    try {
        return decodeURIComponent(segment);
    } catch {
        return undefined;
    }
}

export function desktopSaveDataRouteOf(pathname: string): DesktopSaveDataRoute | undefined {
    if (!isDesktopSaveDataPath(pathname)) return undefined;
    const segments = pathname.slice(DESKTOP_SAVE_DATA_PATH.length).split(PATH_SEPARATOR);
    if (segments.length !== ROUTE_SEGMENTS) return undefined;
    const gameFolder = decodedSegment(segments[0]), key = decodedSegment(segments[1]);
    if (gameFolder === undefined || key === undefined || saveFolderNameOf(gameFolder) !== gameFolder) return undefined;
    if (key.length === 0) return {gameFolder, key: undefined};
    return isSaveDataKey(key) ? {gameFolder, key} : undefined;
}

function isTextRecord(value: unknown): value is Record<string, string> {
    return typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every(text => typeof text === "string");
}

export function isDesktopSaveDataListing(value: unknown): value is DesktopSaveDataListing {
    if (typeof value !== "object" || value === null) return false;
    const listing = value as Partial<Record<keyof DesktopSaveDataListing, unknown>>;
    return typeof listing.directory === "string" && isTextRecord(listing.documents) && Object.keys(listing.documents).every(isSaveDataKey);
}
