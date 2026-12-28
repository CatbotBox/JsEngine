import {ONLINE_FOLDER} from "../../engine/leaderboards";

const PATH_SEPARATOR = "/";

export type OnlineSegments = readonly (string | undefined)[];

function decodedSegment(segment: string): string | undefined {
    try {
        return decodeURIComponent(segment);
    } catch {
        return undefined;
    }
}

export function onlineSegmentsOf(pathname: string): OnlineSegments | undefined {
    const [, folder, ...segments] = pathname.split(PATH_SEPARATOR).map(decodedSegment);
    return folder === ONLINE_FOLDER && segments.length > 0 ? segments : undefined;
}
