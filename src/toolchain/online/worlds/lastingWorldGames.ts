import {readFileSync, statSync} from "fs";
import {join} from "path";
import {errorText} from "../../../engine/debugging/errorText";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../../engine/project/projectManifest";
import {lastingWorldOf} from "../../../engine/project/projectTargets";
import type {LastingWorldSettings} from "../../../engine/project/projectTargets";
import {isGameSlug} from "../declaredBoards";

const UTF8 = "utf8";

interface KnownManifest {
    readonly change: string;
    readonly settingsOrNone: LastingWorldSettings | undefined;
}

export class LastingWorldGames {
    private readonly knownByGame = new Map<string, KnownManifest>();

    public constructor(private readonly siteFolder: string) {
    }

    public settingsOf(game: string): LastingWorldSettings | undefined {
        if (!isGameSlug(game)) return undefined;
        const path = join(this.siteFolder, game, PROJECT_MANIFEST_FILE), file = statSync(path, {throwIfNoEntry: false});
        if (file?.isFile() !== true) return undefined;
        const change = `${file.mtimeMs} ${file.size}`, known = this.knownByGame.get(game);
        if (known?.change === change) return known.settingsOrNone;
        const settingsOrNone = this.readSettings(game, path);
        this.knownByGame.set(game, {change, settingsOrNone});
        return settingsOrNone;
    }

    private readSettings(game: string, path: string): LastingWorldSettings | undefined {
        try {
            const validation = validateProjectManifest(readFileSync(path, UTF8));
            if (!validation.ok) throw new Error(validation.problems.join("; "));
            return lastingWorldOf(validation.manifest.targets);
        } catch (error) {
            console.error(`${game} has no lasting world: ${errorText(error)}`);
            return undefined;
        }
    }
}
