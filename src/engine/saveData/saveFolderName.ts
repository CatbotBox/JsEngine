import {fileSafeNameOf} from "../platform/fileSafeName";

const UNNAMED_GAME_FOLDER = "game";
const RESERVED_FOLDERS: ReadonlySet<string> = new Set([".", ".."]);

export function saveFolderNameOf(gameName: string): string {
    const safe = fileSafeNameOf(gameName.trim());
    return safe.length > 0 && !RESERVED_FOLDERS.has(safe) ? safe : UNNAMED_GAME_FOLDER;
}
