import {blueprintJsonText, blueprintJsonOf, parseBlueprintFile} from "../../../engine/blueprints/blueprintFile";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import type {ProjectFileVersion} from "../../project/projectFileVersions";
import type {EditorPrompts} from "../editorPrompts";
import type {EditorNoticeLevel} from "../editorSession";
import {writeExpectingVersion} from "../fileConflicts";
import type {DocumentWriteOutcome} from "../fileConflicts";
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

export type BlueprintWrite = (host: BlueprintEditorHost, path: string, text: string) => Promise<DocumentWriteOutcome>;

export async function writeUnchangedBlueprint(host: BlueprintEditorHost, path: string, text: string): Promise<DocumentWriteOutcome> {
    await writeExpectingVersion(host.files(), host.fileVersions, path, text, host.fileVersions.of(path));
    return "saved";
}
