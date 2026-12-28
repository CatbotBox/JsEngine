import {basename, join} from "path";
import {matchServersFolderOf, WEB_DIST, WINDOW_DIST} from "../repoPaths";

export interface GameServerPlace {
    readonly scriptsFolder: string;
    readonly siteFolder: string;
}

const WINDOW_SCRIPTS_FOLDER = "game-servers";

const SCRIPT_EXTENSION = ".js";
export const WINDOW_GAME_SERVERS: GameServerPlace = {scriptsFolder: join(WINDOW_DIST, WINDOW_SCRIPTS_FOLDER), siteFolder: WEB_DIST};

export function matchServersOf(siteFolder: string): GameServerPlace {
    return {scriptsFolder: matchServersFolderOf(siteFolder), siteFolder};
}

export function gameServerScriptFile(game: string): string {
    return game + SCRIPT_EXTENSION;
}

export function gameOfServerScript(scriptFile: string): string {
    return basename(scriptFile, SCRIPT_EXTENSION);
}

export function gameServerScriptIn({scriptsFolder}: GameServerPlace, game: string): string {
    return join(scriptsFolder, gameServerScriptFile(game));
}
