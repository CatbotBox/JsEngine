import {importAsepriteSpriteAnimation, isAsepriteSheetJson, spriteAnimationFileText} from "../../engine/animation";
import type {AsepriteSpriteAnimationImport} from "../../engine/animation";
import type {EditorNoticeLevel} from "./editorSession";
import {captureFileTree, FileExistenceCommand, newFileSnapshot} from "./fileUndo";
import type {ProjectFileOperations} from "./fileUndo";
import {normalizeProjectPath, projectFileKind} from "./projectFiles";
import {CompositeCommand} from "./undoStack";
import type {UndoCommand} from "./undoStack";

export const IMPORT_ASEPRITE_LABEL = "Import Aseprite Animation";
export const ASEPRITE_SHEET_EXTENSION = ".json";
export const NOT_IMPORTABLE_AS_ASEPRITE_REASON = "Only a .json file that is no other kind of project file can be an Aseprite sprite sheet";

export interface AsepriteImportServices {
    readonly files: ProjectFileOperations;

    readText(path: string): Promise<string>;

    run<T>(work: () => Promise<T>): Promise<T | undefined>;

    confirmOverwrite(path: string): Promise<boolean>;

    record(command: UndoCommand): void;

    notice(level: EditorNoticeLevel, text: string): void;
}

interface PlannedAsepriteImport {
    readonly imported: AsepriteSpriteAnimationImport;
    readonly overwrites: boolean;
}

export function isAsepriteImportCandidate(path: string): boolean {
    return projectFileKind(path) === "other" && path.toLowerCase().endsWith(ASEPRITE_SHEET_EXTENSION);
}

export function asepriteImportProblem(path: string): string | undefined {
    return isAsepriteImportCandidate(path) ? undefined : NOT_IMPORTABLE_AS_ASEPRITE_REASON;
}

export function notAsepriteSheetText(path: string): string {
    return `${path} is not an Aseprite sprite sheet JSON`;
}

export function importedAsepriteText(jsonPath: string, animationPath: string, warningCount: number): string {
    const imported = `Imported ${jsonPath} as ${animationPath}`;
    if (warningCount === 0) return imported;
    return `${imported} with ${warningCount === 1 ? "1 warning" : `${warningCount} warnings`}; see the Console`;
}

export function asepriteWarningText(jsonPath: string, warning: string): string {
    return `${jsonPath}: ${warning}`;
}

function isAsepriteSheetText(text: string): boolean {
    try {
        return isAsepriteSheetJson(JSON.parse(text));
    } catch {
        return false;
    }
}

async function projectFileExists(files: ProjectFileOperations, path: string): Promise<boolean> {
    return (await files.list()).some(entry => normalizeProjectPath(entry.path) === path);
}

async function writtenImportCommand(files: ProjectFileOperations, imported: AsepriteSpriteAnimationImport): Promise<UndoCommand> {
    const path = normalizeProjectPath(imported.animationPath);
    const text = spriteAnimationFileText(imported.document);
    const replaced = await projectFileExists(files, path) ? await captureFileTree(files, path) : undefined;
    await files.write(path, text);
    const created = new FileExistenceCommand(IMPORT_ASEPRITE_LABEL, [newFileSnapshot(path, text)], true);
    if (replaced === undefined) return created;
    return new CompositeCommand(IMPORT_ASEPRITE_LABEL, [new FileExistenceCommand(IMPORT_ASEPRITE_LABEL, [replaced], false), created]);
}

export async function importAsepriteAnimation(services: AsepriteImportServices, jsonPath: string): Promise<string | undefined> {
    const path = normalizeProjectPath(jsonPath);
    const planned = await services.run(async (): Promise<PlannedAsepriteImport | undefined> => {
        const text = await services.readText(path);
        if (!isAsepriteSheetText(text)) {
            services.notice("warn", notAsepriteSheetText(path));
            return undefined;
        }
        const imported = importAsepriteSpriteAnimation(text, path);
        return {imported, overwrites: await projectFileExists(services.files, normalizeProjectPath(imported.animationPath))};
    });
    if (planned === undefined) return undefined;
    const {imported, overwrites} = planned;
    const animationPath = normalizeProjectPath(imported.animationPath);
    if (overwrites && !await services.confirmOverwrite(animationPath)) return undefined;
    const written = await services.run(async () => {
        services.record(await writtenImportCommand(services.files, imported));
        return animationPath;
    });
    if (written === undefined) return undefined;
    for (const warning of imported.warnings) services.notice("warn", asepriteWarningText(path, warning));
    services.notice(imported.warnings.length === 0 ? "info" : "warn", importedAsepriteText(path, written, imported.warnings.length));
    return written;
}
