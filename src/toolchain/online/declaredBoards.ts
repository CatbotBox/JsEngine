import {readFileSync, statSync} from "fs";
import {join} from "path";
import {errorText} from "../../engine/debugging/errorText";
import {isBoardId, LEADERBOARD_SETTINGS_SCHEMA_ENTRY, LEADERBOARD_SETTINGS_TYPE_NAME, LeaderboardSettings} from "../../engine/leaderboards";
import type {LeaderboardGroup} from "../../engine/leaderboards";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import {ComponentSchemaRegistry, DataAssets, registerSchemaEntries} from "../../engine/scene";
import {nodePlatform} from "../../hosts/terminal";

const GAME_SLUG = /^[a-z0-9-]+$/;
const UTF8 = "utf8";
const NO_GROUPS: readonly LeaderboardGroup[] = [];
const LOWEST_DETAIL = 0;

interface KnownFile {
    readonly path: string;
    readonly versionOrNone: string | undefined;
}

interface KnownGame {
    readonly files: readonly KnownFile[];
    readonly groups: readonly LeaderboardGroup[];
}

export function isGameSlug(text: string): boolean {
    return GAME_SLUG.test(text);
}

function fileAt(path: string): KnownFile {
    try {
        const file = statSync(path, {throwIfNoEntry: false});
        return {path, versionOrNone: file?.isFile() === true ? `${file.mtimeMs} ${file.size}` : undefined};
    } catch {
        return {path, versionOrNone: undefined};
    }
}

function isUnchanged({path, versionOrNone}: KnownFile): boolean {
    return fileAt(path).versionOrNone === versionOrNone;
}

function isFileSystemError(error: unknown): boolean {
    return typeof (error as NodeJS.ErrnoException).code === "string";
}

function idsProblem(kind: string, ids: readonly string[]): string | undefined {
    const unusable = ids.find(id => !isBoardId(id));
    if (unusable !== undefined) return `the ${kind} id ${JSON.stringify(unusable)} must be 1 to 40 letters, digits, "_" or "-"`;
    const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
    return repeated === undefined ? undefined : `the ${kind} id "${repeated}" is there twice`;
}

function groupProblem({id, min, max, details, boards}: LeaderboardGroup): string | undefined {
    if (min > max) return `the group "${id}" has a min above its max`;
    const detail = details.find(each => each.max < LOWEST_DETAIL);
    if (detail !== undefined) return `the detail "${detail.id}" has a max below ${LOWEST_DETAIL}`;
    return idsProblem("board", boards) ?? idsProblem("detail", details.map(each => each.id));
}

function groupsProblem(groups: readonly LeaderboardGroup[]): string | undefined {
    return idsProblem("group", groups.map(group => group.id)) ?? groups.map(groupProblem).find(problem => problem !== undefined);
}

function settingsPathOf(manifestPath: string): string | undefined {
    const validation = validateProjectManifest(readFileSync(manifestPath, UTF8));
    if (!validation.ok) throw new Error(validation.problems.join("; "));
    return validation.manifest.resources?.find(({type}) => type === LEADERBOARD_SETTINGS_TYPE_NAME)?.path;
}

function leaderboardRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerSchemaEntries(registry, [LEADERBOARD_SETTINGS_SCHEMA_ENTRY]);
    return registry;
}

export class DeclaredBoards {
    private readonly knownByGame = new Map<string, KnownGame>();
    private readonly registry = leaderboardRegistry();

    public constructor(private readonly siteFolder: string) {
    }

    public groupsOf(game: string): readonly LeaderboardGroup[] | undefined {
        if (!isGameSlug(game)) return undefined;
        const manifest = fileAt(join(this.siteFolder, game, PROJECT_MANIFEST_FILE)), known = this.knownByGame.get(game);
        if (manifest.versionOrNone === undefined) {
            this.knownByGame.delete(game);
            return undefined;
        }
        if (known !== undefined && known.files.every(isUnchanged)) return known.groups;
        const read = this.readGame(game, manifest);
        this.knownByGame.set(game, read);
        return read.groups;
    }

    private readGame(game: string, manifest: KnownFile): KnownGame {
        const files = [manifest];
        try {
            const settingsPath = settingsPathOf(manifest.path);
            if (settingsPath === undefined) return {files, groups: NO_GROUPS};
            const settings = fileAt(join(this.siteFolder, game, settingsPath));
            files.push(settings);
            return {files, groups: this.readGroups(settings.path)};
        } catch (error) {
            if (isFileSystemError(error)) throw error;
            console.error(`${game} has no online scores: ${errorText(error)}`);
            return {files, groups: NO_GROUPS};
        }
    }

    private readGroups(settingsPath: string): readonly LeaderboardGroup[] {
        const {groups} = new DataAssets(this.registry, nodePlatform()).load(settingsPath, LeaderboardSettings), problem = groupsProblem(groups);
        if (problem !== undefined) throw new Error(`${settingsPath}: ${problem}`);
        return groups;
    }
}
