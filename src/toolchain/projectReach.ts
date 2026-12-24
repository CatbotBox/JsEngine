import {existsSync, readdirSync, realpathSync} from "fs";
import {dirname, join, relative} from "path";
import {isInGitFolder, isInsideDirectory} from "../editor/desktop/projectPaths";
import {CliError} from "./cliArguments";
import {displayPath} from "./project";
import {REPO_ROOT} from "./repoPaths";

const PACKAGES_FOLDER = "node_modules";
const ENGINE_SOURCES = "src";
const FOLDERS_WITHOUT_PROJECT_FILES: ReadonlySet<string> = new Set([".git", ".jsengine", PACKAGES_FOLDER]);

function realPathOrNone(path: string): string | undefined {
    return existsSync(path) ? realpathSync(path) : undefined;
}

function foldersAbove(folder: string): string[] {
    const parent = dirname(folder);
    return parent === folder ? [] : [parent, ...foldersAbove(parent)];
}

function linksUnder(folder: string): string[] {
    return readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
        const path = join(folder, entry.name);
        if (FOLDERS_WITHOUT_PROJECT_FILES.has(entry.name)) return [];
        if (entry.isSymbolicLink()) return [path];
        return entry.isDirectory() ? linksUnder(path) : [];
    });
}

export class ProjectReach {
    private readonly projectFolders: readonly string[];
    private readonly sharedFolders: readonly string[];

    public constructor(private readonly folder: string, repoRoot: string = REPO_ROOT) {
        const realFolder = realpathSync(folder);
        this.projectFolders = [folder, realFolder];
        this.sharedFolders = [join(repoRoot, ENGINE_SOURCES), ...[repoRoot, ...foldersAbove(realFolder)].map(above => join(above, PACKAGES_FOLDER))]
            .flatMap(shared => realPathOrNone(shared) ?? []);
    }

    public holds(path: string): boolean {
        return this.projectFolders.some(folder => isInsideDirectory(folder, path) && !isInGitFolder(relative(folder, path)))
            || this.sharedFolders.some(folder => isInsideDirectory(folder, path));
    }

    public refusalOf(path: string): string {
        return `${displayPath(path)} is not a file of the project; its code can use the project's own files, its installed packages and the engine`;
    }

    public refuseLinksLeadingOut(): void {
        const leadingOut = linksUnder(this.folder).filter(link => !this.holds(realPathOrNone(link) ?? link));
        if (leadingOut.length > 0) throw new CliError(`${displayPath(this.folder)} has links that lead out of it; put the files themselves into the project:`, leadingOut.map(displayPath));
    }
}
