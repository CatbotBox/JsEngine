import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import type {ProjectResourceBinding} from "../../engine/project/projectManifest";
import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import {SCHEMA_IDENTIFIER} from "../../engine/scene/dataAssetSchemaSyntax";
import {dataAssetPathProblem, dataAssetText} from "./dataAssetDrafts";
import type {EditorPrompts} from "./editorPrompts";
import {FileExistenceCommand, newFileSnapshot, writeFileForUndo} from "./fileUndo";
import type {ProjectFileOperations} from "./fileUndo";
import {manifestWithResource} from "./projectManifestEdits";
import {normalizeProjectPath, uniqueChildPath} from "./projectFiles";
import {CompositeCommand} from "./undoStack";
import type {UndoCommand} from "./undoStack";

export interface ResourceRequest {
    readonly typeName: string;
    readonly path: string;
}

export interface ResourcePromptOptions {
    readonly existingPaths: ReadonlySet<string>;
    readonly takenTypeNames: ReadonlySet<string>;
    readonly folder: string;
}

export const DEFAULT_RESOURCE_NAME = "NewResource";

const NO_BINDINGS: readonly ProjectResourceBinding[] = [];
const PROBLEM_SEPARATOR = "; ";
const FIRST_LETTER_LENGTH = 1;

export function resourceNameProblem(name: string, takenTypeNames: ReadonlySet<string>): string | undefined {
    const trimmed = name.trim();
    if (!SCHEMA_IDENTIFIER.test(trimmed)) return "A resource name is a TypeScript identifier, such as Score";
    if (takenTypeNames.has(trimmed)) return `${trimmed} is already the name of a resource, component or asset type`;
    return undefined;
}

function manifestBindings(manifestText: string): readonly ProjectResourceBinding[] {
    const validated = validateProjectManifest(manifestText);
    return validated.ok ? validated.manifest.resources ?? NO_BINDINGS : NO_BINDINGS;
}

export function manifestResourceTypes(manifestText: string): readonly string[] {
    return manifestBindings(manifestText).map(binding => binding.type);
}

export function manifestBindsResource(manifestText: string, {type, path}: ProjectResourceBinding): boolean {
    return manifestBindings(manifestText).some(binding => binding.type === type && normalizeProjectPath(binding.path) === normalizeProjectPath(path));
}

export function resourceText(typeName: string): string {
    return dataAssetText({type: typeName, schema: {}}, {});
}

export function resourceFileStem(typeName: string): string {
    return typeName.slice(0, FIRST_LETTER_LENGTH).toLowerCase() + typeName.slice(FIRST_LETTER_LENGTH);
}

export async function askForResource(prompts: EditorPrompts, options: ResourcePromptOptions): Promise<ResourceRequest | undefined> {
    const typeName = await prompts.askForText({
        title: "New resource",
        label: "Resource name (its class is named after it)",
        initialValue: DEFAULT_RESOURCE_NAME,
        confirmText: "Next",
        validate: value => resourceNameProblem(value, options.takenTypeNames),
    });
    if (typeName === undefined) return undefined;
    const trimmed = typeName.trim();
    const path = await prompts.askForText({
        title: `New ${trimmed} resource`,
        label: "File path in the project",
        initialValue: uniqueChildPath(options.existingPaths, options.folder, resourceFileStem(trimmed), DATA_ASSET_FILE_SUFFIX),
        confirmText: "Create",
        validate: value => dataAssetPathProblem(value, options.existingPaths),
    });
    return path === undefined ? undefined : {typeName: trimmed, path: normalizeProjectPath(path.trim())};
}

export async function createResource(files: ProjectFileOperations, request: ResourceRequest): Promise<UndoCommand> {
    const label = `Create ${request.typeName} Resource`;
    const edit = manifestWithResource(new TextDecoder().decode(await files.read(PROJECT_MANIFEST_FILE)), {type: request.typeName, path: request.path});
    if (!edit.ok) throw new Error(`${PROJECT_MANIFEST_FILE}: ${edit.problems.join(PROBLEM_SEPARATOR)}`);
    const text = resourceText(request.typeName);
    await files.write(request.path, text);
    const bound = await writeFileForUndo(files, label, PROJECT_MANIFEST_FILE, edit.text);
    return new CompositeCommand(label, [new FileExistenceCommand(label, [newFileSnapshot(request.path, text)], true), bound]);
}
