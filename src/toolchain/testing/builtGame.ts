import {mkdirSync, writeFileSync} from "fs";
import {dirname, join} from "path";
import {LEADERBOARD_SETTINGS_TYPE_NAME} from "../../engine/leaderboards";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {dataAssetDocumentText, newDataAssetDocument} from "../../engine/scene/dataAssetDocument";
import type {SceneJsonValue} from "../../engine/scene/sceneDocument";

export const LEADERBOARDS_PATH = "assets/leaderboards.asset.json";

const GAME_PAGE_FILE = "index.html";

export type DeclaredGroups = SceneJsonValue;

export function writeBuiltFile(site: string, game: string, path: string, text: string): void {
    const file = join(site, game, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, text);
}

export function writeBuiltGameWithoutBoards(site: string, game: string): void {
    writeBuiltFile(site, game, GAME_PAGE_FILE, `the page of ${game}`);
    writeBuiltFile(site, game, PROJECT_MANIFEST_FILE, JSON.stringify({name: game, resources: []}));
}

export function writeBuiltGame(site: string, game: string, groups: DeclaredGroups): void {
    writeBuiltFile(site, game, GAME_PAGE_FILE, `the page of ${game}`);
    writeBuiltFile(site, game, PROJECT_MANIFEST_FILE, JSON.stringify({name: game, resources: [{type: LEADERBOARD_SETTINGS_TYPE_NAME, path: LEADERBOARDS_PATH}]}));
    writeBuiltFile(site, game, LEADERBOARDS_PATH, dataAssetDocumentText(newDataAssetDocument(LEADERBOARD_SETTINGS_TYPE_NAME, {groups})));
}
