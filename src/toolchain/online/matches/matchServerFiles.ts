import {createHash} from "crypto";
import {existsSync, readdirSync, readFileSync, statSync} from "fs";
import {join} from "path";
import type {GameServerFiles} from "../../../editor/desktop";
import {serverOnlyFolderOf} from "../../../hosts/server";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {projectAssetManifestPath} from "../../../hosts/web/projectAssetManifest";
import {gameOfServerScript, gameServerScriptIn, matchServersOf} from "../../build/gameServerScripts";
import type {GameServerPlace} from "../../build/gameServerScripts";
import {WEB_PROJECT_DIRECTORY} from "../../projectLayout";
import {slashed} from "../../repoPaths";
import {isGameSlug} from "../declaredBoards";

export interface MatchServerFiles extends GameServerFiles {
    readonly version: string;
}

interface VersionedFile {
    readonly name: string;
    readonly path: string;
    readonly change: string;
}

interface KnownVersion {
    readonly changes: string;
    readonly version: string;
}

const HASH_ALGORITHM = "sha256";
const VERSION_DIGITS = 16;
const SCRIPT_NAME = "";
const FIELD_END = "\0";
const ASSET_LIST_WITH_TIMES = projectAssetManifestPath(WEB_PROJECT_DIRECTORY);

function versionedFile(name: string, path: string): VersionedFile | undefined {
    const file = statSync(path, {throwIfNoEntry: false});
    return file?.isFile() === true ? {name, path, change: [name, file.mtimeMs, file.size].join(FIELD_END)} : undefined;
}

function dataFilesOf(folder: string): VersionedFile[] {
    const names = readdirSync(folder, {recursive: true, encoding: "utf8"}).map(slashed).filter(name => name !== ASSET_LIST_WITH_TIMES).sort();
    return names.flatMap(name => versionedFile(name, join(folder, name)) ?? []);
}

function serverOnlyFilesOf(script: string): VersionedFile[] {
    const folder = serverOnlyFolderOf(script);
    return existsSync(folder) ? dataFilesOf(folder) : [];
}

function versionOf(files: readonly VersionedFile[]): string {
    const hash = createHash(HASH_ALGORITHM);
    for (const {name, path} of files) {
        const bytes = readFileSync(path);
        hash.update([name, bytes.length, ""].join(FIELD_END)).update(bytes);
    }
    return hash.digest("hex").slice(0, VERSION_DIGITS);
}

export class MatchServers {
    private readonly place: GameServerPlace;
    private readonly knownByGame = new Map<string, KnownVersion>();

    public constructor(siteFolder: string) {
        this.place = matchServersOf(siteFolder);
    }

    public games(): string[] {
        const {scriptsFolder} = this.place;
        if (!existsSync(scriptsFolder)) return [];
        return readdirSync(scriptsFolder).map(gameOfServerScript).filter(game => this.isBuilt(game)).sort();
    }

    public filesOf(game: string): MatchServerFiles | undefined {
        const script = this.scriptOf(game);
        if (script === undefined) {
            this.knownByGame.delete(game);
            return undefined;
        }
        const dataDirectory = this.dataDirectoryOf(game);
        return {script: script.path, dataDirectory, version: this.versionOf(game, [script, ...dataFilesOf(dataDirectory), ...serverOnlyFilesOf(script.path)])};
    }

    private isBuilt(game: string): boolean {
        return this.scriptOf(game) !== undefined;
    }

    private dataDirectoryOf(game: string): string {
        return join(this.place.siteFolder, game);
    }

    private scriptOf(game: string): VersionedFile | undefined {
        if (!isGameSlug(game) || versionedFile(PROJECT_MANIFEST_FILE, join(this.dataDirectoryOf(game), PROJECT_MANIFEST_FILE)) === undefined) return undefined;
        return versionedFile(SCRIPT_NAME, gameServerScriptIn(this.place, game));
    }

    private versionOf(game: string, files: readonly VersionedFile[]): string {
        const changes = files.map(file => file.change).join(FIELD_END), known = this.knownByGame.get(game);
        if (known?.changes === changes) return known.version;
        const version = versionOf(files);
        this.knownByGame.set(game, {changes, version});
        return version;
    }
}
