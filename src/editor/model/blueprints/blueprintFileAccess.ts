import {blueprintJsonText, blueprintJsonOf, parseBlueprintFile} from "../../../engine/blueprints/blueprintFile";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import type {ProjectFileVersion} from "../../project/projectFileVersions";
import type {EditorPrompts} from "../editorPrompts";
import type {EditorNoticeLevel} from "../editorSession";
import {askForFileConflictChoice, conflictOf, versionToOverwrite, writeExpectingVersion} from "../fileConflicts";
import {readVersionedText} from "../loadedFileVersions";
import type {LoadedFileVersions} from "../loadedFileVersions";
import type {BlueprintState} from "./blueprintGraphJson";
import type {BlueprintTextMeasure} from "./blueprintNodeWidths";
import type {BlueprintReporter, BlueprintScheduler} from "./blueprintReportFeed";

export interface BlueprintEditorHost {
    readonly fileVersions: LoadedFileVersions;
    readonly prompts: EditorPrompts;
    readonly reporter: BlueprintReporter;
    readonly scheduler: BlueprintScheduler;

    files(): ProjectFileSystem;

    textMeasure(): BlueprintTextMeasure;

    notice(level: EditorNoticeLevel, text: string): void;
}

export interface LoadedBlueprint {
    readonly state: BlueprintState;
    readonly text: string;
    readonly version: ProjectFileVersion;
}

export interface BlueprintSave {
    readonly path: string;
    readonly savedText: string;
    readonly text: string;
}

export type BlueprintWriteOutcome = "saved" | "reloadTheirs" | "kept";

export function blueprintStateOf(text: string, path: string): BlueprintState {
    parseBlueprintFile(text, path);
    return blueprintJsonOf(text, path);
}

export function savedTextOf(text: string, path: string): string | undefined {
    try {
        return blueprintJsonText(blueprintStateOf(text, path));
    } catch {
        return undefined;
    }
}

export async function readBlueprint(files: ProjectFileSystem, path: string): Promise<LoadedBlueprint> {
    const {text, version} = await readVersionedText(files, path);
    const state = blueprintStateOf(text, path);
    return {state, text: blueprintJsonText(state), version};
}

export type BlueprintWrite = (host: BlueprintEditorHost, path: string, text: string) => Promise<BlueprintWriteOutcome>;

export async function writeUnchangedBlueprint(host: BlueprintEditorHost, path: string, text: string): Promise<BlueprintWriteOutcome> {
    await writeExpectingVersion(host.files(), host.fileVersions, path, text, host.fileVersions.of(path));
    return "saved";
}

export async function writeBlueprint(host: BlueprintEditorHost, path: string, text: string): Promise<BlueprintWriteOutcome> {
    const files = host.files(), versions = host.fileVersions;
    try {
        await writeExpectingVersion(files, versions, path, text, versions.of(path));
        return "saved";
    } catch (error) {
        const conflict = conflictOf(error);
        if (conflict === undefined) throw error;
        const choice = await askForFileConflictChoice(host.prompts, conflict);
        if (choice === "overwrite") {
            await writeExpectingVersion(files, versions, path, text, versionToOverwrite(conflict));
            return "saved";
        }
        if (choice === "reload") return "reloadTheirs";
        host.notice("info", `${path} was not saved; your changes are still open`);
        return "kept";
    }
}
