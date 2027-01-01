import {BLUEPRINT_FILE_SUFFIX, blueprintJsonOf} from "../../../engine/blueprints/blueprintFile";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {filesWithSuffixes} from "../assetChoices";
import {writeExpectingVersion} from "../fileConflicts";
import {readVersionedText} from "../loadedFileVersions";
import {manifestBindsResource} from "../resourceCreation";
import type {ResourceFieldRename} from "../resourceFieldRename";
import type {BlueprintEditor} from "./blueprintEditor";
import type {BlueprintEditorHost, BlueprintSave} from "./blueprintFileAccess";
import {withRenamesApplied, withRenamesAppliedToText} from "./blueprintRenameRewrites";
import {blueprintRenamesOf, hasRenames, resourceFieldRenames} from "./blueprintRenames";
import type {BlueprintRenames} from "./blueprintRenames";
import {errorText} from "../../../engine/debugging/errorText";

export const UPDATE_REFERENCES_LABEL = "Update Renamed References";

type OpenEditorOf = (path: string) => BlueprintEditor | undefined;
type UpdatedReferences = "none" | "unsaved" | "saved";

interface RenameOrigin {
    readonly path: string;
    readonly renames: BlueprintRenames;
}

const PATH_SEPARATOR = ", ";
const NOTHING_TO_SAVE = "";

function renamedTextOf(text: string, path: string, renames: BlueprintRenames): string {
    try {
        return withRenamesAppliedToText(text, path, renames);
    } catch {
        return text;
    }
}

async function updateOpenReferences(editor: BlueprintEditor, renames: BlueprintRenames): Promise<UpdatedReferences> {
    const wasSaved = !editor.dirty;
    if (!editor.applyToFile(UPDATE_REFERENCES_LABEL, file => withRenamesApplied(file, renames), editor.graph)) return "none";
    if (wasSaved) await editor.saveUnlessChangedOnDisk();
    return editor.dirty ? "unsaved" : "saved";
}

async function updateReferences(host: BlueprintEditorHost, openEditorOrUndefined: BlueprintEditor | undefined, path: string, renames: BlueprintRenames): Promise<UpdatedReferences> {
    const editor = openEditorOrUndefined;
    if (editor?.fileState !== undefined) return updateOpenReferences(editor, renames);
    const files = host.files(), {text, version} = await readVersionedText(files, path);
    const renamed = renamedTextOf(text, path, renames);
    if (renamed === text) return "none";
    await writeExpectingVersion(files, host.fileVersions, path, renamed, version);
    return "saved";
}

async function updateBlueprints(host: BlueprintEditorHost, openEditorOf: OpenEditorOf, origin: RenameOrigin): Promise<void> {
    const updated: string[] = [], unsaved: string[] = [];
    try {
        for (const path of filesWithSuffixes(await host.files().list(), [BLUEPRINT_FILE_SUFFIX]).filter(each => each !== origin.path)) {
            try {
                const references = await updateReferences(host, openEditorOf(path), path, origin.renames);
                if (references !== "none") updated.push(path);
                if (references === "unsaved") unsaved.push(path);
            } catch (error) {
                host.notice("warn", `${path} was not updated for the names ${origin.path} changed: ${errorText(error)}`);
            }
        }
    } catch (error) {
        host.notice("warn", `The blueprints that use ${origin.path} were not updated for its renames: ${errorText(error)}`);
    }
    if (updated.length === 0) return;
    const toSave = unsaved.length === 0 ? NOTHING_TO_SAVE : `. Still to be saved: ${unsaved.join(PATH_SEPARATOR)}`;
    host.notice("info", `Updated the names ${origin.path} changed in ${updated.join(PATH_SEPARATOR)}${toSave}`);
}

export async function propagateBlueprintRenames(host: BlueprintEditorHost, openEditorOf: OpenEditorOf, save: BlueprintSave): Promise<void> {
    const renames = blueprintRenamesOf(blueprintJsonOf(save.savedText, save.path), blueprintJsonOf(save.text, save.path));
    if (hasRenames(renames)) await updateBlueprints(host, openEditorOf, {path: save.path, renames});
}

export async function propagateResourceFieldRename(host: BlueprintEditorHost, openEditorOf: OpenEditorOf, rename: ResourceFieldRename): Promise<void> {
    const manifestText = await host.files().readText(PROJECT_MANIFEST_FILE).catch(() => undefined);
    if (manifestText === undefined || !manifestBindsResource(manifestText, rename)) return;
    await updateBlueprints(host, openEditorOf, {path: rename.path, renames: resourceFieldRenames(rename)});
}
