import {existsSync, mkdirSync, readFileSync} from "fs";
import {dirname, join, relative, resolve} from "path";
import {saveFile} from "../../editor/desktop/savedFiles";
import {importAsepriteSpriteAnimation, SPRITE_ANIMATION_FILE_SUFFIX, spriteAnimationFileText} from "../../engine/animation";
import type {AsepriteSpriteAnimationImport} from "../../engine/animation";
import {CliError, EXIT_SUCCESS, parseOptions, usageError} from "../cliArguments";
import {isInside} from "../generate/projectSources";
import {displayPath, projectFolderOf} from "../project";
import {slashed} from "../repoPaths";
import {PROJECT_OPTION} from "../targets";
import type {CommandResult} from "./command";

const ASEPRITE_KIND = "aseprite";
const IMPORT_KINDS: readonly string[] = [ASEPRITE_KIND];
const OPTION_PREFIX = "--";

const OPTIONS = {
    project: PROJECT_OPTION,
    out: {kind: "value"},
    force: {kind: "flag"},
} as const;

function isPositional(arg: string | undefined): arg is string {
    return arg !== undefined && !arg.startsWith(OPTION_PREFIX);
}

function projectPathOf(folder: string, path: string, role: string): string {
    if (!isInside(folder, path)) throw new CliError(`${role} ${displayPath(path)} is outside the project ${displayPath(folder)}; give a path inside it`);
    return slashed(relative(folder, path));
}

function readSheetJson(path: string): string {
    try {
        return readFileSync(path, "utf8");
    } catch (error) {
        throw new CliError(`cannot read ${displayPath(path)}: ${error instanceof Error ? error.message : String(error)}`);
    }
}

function convertedSheetJson(jsonFile: string, jsonPath: string): AsepriteSpriteAnimationImport {
    const text = readSheetJson(jsonFile);
    try {
        return importAsepriteSpriteAnimation(text, jsonPath);
    } catch (error) {
        throw new CliError(`${displayPath(jsonFile)}: ${error instanceof Error ? error.message : String(error)}`);
    }
}

function outputPathOf(folder: string, out: string | undefined, suggested: string): string {
    if (out === undefined) return join(folder, suggested);
    if (!out.endsWith(SPRITE_ANIMATION_FILE_SUFFIX)) throw usageError(`--out must end with ${SPRITE_ANIMATION_FILE_SUFFIX}; got "${out}"`);
    const path = resolve(out);
    projectPathOf(folder, path, "--out");
    return path;
}

async function importAseprite(jsonArgument: string, args: readonly string[]): Promise<CommandResult> {
    const options = parseOptions("import", args, OPTIONS);
    const folder = projectFolderOf(options.value("project"));
    const jsonFile = resolve(jsonArgument);
    const jsonPath = projectPathOf(folder, jsonFile, "the Aseprite JSON");
    const imported = convertedSheetJson(jsonFile, jsonPath);
    const sheetFile = join(folder, imported.sheetPath);
    if (!existsSync(sheetFile)) throw new CliError(`the sheet ${imported.sheetPath} that ${jsonPath} names does not exist in ${displayPath(folder)}; export the image next to the JSON`);
    const target = outputPathOf(folder, options.value("out"), imported.animationPath);
    if (existsSync(target) && !options.flag("force")) throw new CliError(`${displayPath(target)} already exists; pass --force to overwrite it`);
    mkdirSync(dirname(target), {recursive: true});
    await saveFile(target, spriteAnimationFileText(imported.document));
    console.log(`wrote ${displayPath(target)}`);
    for (const warning of imported.warnings) console.warn(`warning: ${warning}`);
    return EXIT_SUCCESS;
}

export async function importCommand(args: readonly string[]): Promise<CommandResult> {
    const [kind, path, ...rest] = args;
    if (!isPositional(kind)) throw usageError(`jsengine import needs a kind first; use one of ${IMPORT_KINDS.join(", ")}`);
    if (kind !== ASEPRITE_KIND) throw usageError(`unknown import kind "${kind}"; use one of ${IMPORT_KINDS.join(", ")}`);
    if (!isPositional(path)) throw usageError("jsengine import aseprite needs the path of the sprite sheet JSON Aseprite exported, e.g. jsengine import aseprite sprites/hero.json");
    return importAseprite(path, rest);
}
