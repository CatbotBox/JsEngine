import {BLUEPRINT_FILE_SUFFIX, blueprintJsonOf} from "../../../engine/blueprints/blueprintFile";
import {filesWithSuffixes} from "../assetChoices";
import {writeExpectingVersion} from "../fileConflicts";
import {readVersionedText} from "../loadedFileVersions";
import type {BlueprintEditor} from "./blueprintEditor";
import type {BlueprintEditorHost, BlueprintSave} from "./blueprintFileAccess";
import {withRenamesApplied, withRenamesAppliedToText} from "./blueprintRenameRewrites";
import {blueprintRenamesOf, hasRenames} from "./blueprintRenames";
import type {BlueprintRenames} from "./blueprintRenames";
import {errorText} from "../../../engine/debugging/errorText";

export const UPDATE_REFERENCES_LABEL = "Update Renamed References";

type OpenEditorOf = (path: string) => BlueprintEditor | undefined;

function renamedTextOf(text: string, path: string, renames: BlueprintRenames): string {
    try {
        return withRenamesAppliedToText(text, path, renames);
    } catch {
        return text;
    }
}

async function updateReferences(host: BlueprintEditorHost, openEditorOrUndefined: BlueprintEditor | undefined, path: string, renames: BlueprintRenames): Promise<boolean> {
    const editor = openEditorOrUndefined;
    if (editor?.fileState !== undefined) return editor.applyToFile(UPDATE_REFERENCES_LABEL, file => withRenamesApplied(file, renames), editor.graph);
    const files = host.files(), {text, version} = await readVersionedText(files, path);
    const renamed = renamedTextOf(text, path, renames);
    if (renamed === text) return false;
    await writeExpectingVersion(files, host.fileVersions, path, renamed, version);
    return true;
}

async function blueprintPathsBesides(host: BlueprintEditorHost, savedPath: string): Promise<readonly string[]> {
    return filesWithSuffixes(await host.files().list(), [BLUEPRINT_FILE_SUFFIX]).filter(path => path !== savedPath);
}

export async function propagateBlueprintRenames(host: BlueprintEditorHost, openEditorOf: OpenEditorOf, save: BlueprintSave): Promise<void> {
    const renames = blueprintRenamesOf(blueprintJsonOf(save.savedText, save.path), blueprintJsonOf(save.text, save.path));
    if (!hasRenames(renames)) return;
    const updated: string[] = [];
    try {
        for (const path of await blueprintPathsBesides(host, save.path)) {
            try {
                if (await updateReferences(host, openEditorOf(path), path, renames)) updated.push(path);
            } catch (error) {
                host.notice("warn", `${path} was not updated for the names ${save.path} changed: ${errorText(error)}`);
            }
        }
    } catch (error) {
        host.notice("warn", `The blueprints that use ${save.path} were not updated for its renames: ${errorText(error)}`);
    }
    if (updated.length > 0) host.notice("info", `Updated the names ${save.path} changed in ${updated.join(", ")}`);
}
