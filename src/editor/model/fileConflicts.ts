import {projectFileBytes, ProjectFileConflictError, projectFileVersionOf} from "../project/projectFileVersions";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import type {EditorPrompts} from "./editorPrompts";
import type {EditorNoticeLevel} from "./editorSession";
import type {LoadedFileVersions} from "./loadedFileVersions";

export type FileConflictChoice = "overwrite" | "reload";
export type ChoicePrompts = Pick<EditorPrompts, "askForChoice">;

export const FILE_CONFLICT_TITLE = "File changed on disk";
export const OVERWRITE_CHOICE_LABEL = "Overwrite";
export const RELOAD_THEIRS_CHOICE_LABEL = "Reload theirs";

const FILE_CONFLICT_CHOICES = [
    {label: OVERWRITE_CHOICE_LABEL, value: "overwrite" as const, primary: true},
    {label: RELOAD_THEIRS_CHOICE_LABEL, value: "reload" as const},
];

export function fileConflictMessage(conflict: ProjectFileConflictError): string {
    const what = conflict.currentVersionOrNullIfMissing === null ? "was removed" : "was saved by someone else";
    return `${conflict.path} ${what} after you opened it. Overwrite it with your version, reload theirs and drop your changes, or cancel?`;
}

export function askForFileConflictChoice(prompts: ChoicePrompts, conflict: ProjectFileConflictError): Promise<FileConflictChoice | undefined> {
    return prompts.askForChoice<FileConflictChoice>({title: FILE_CONFLICT_TITLE, message: fileConflictMessage(conflict), choices: FILE_CONFLICT_CHOICES});
}

export function conflictOf(error: unknown): ProjectFileConflictError | undefined {
    return error instanceof ProjectFileConflictError ? error : undefined;
}

export function versionToOverwrite(conflict: ProjectFileConflictError): ProjectFileVersion | undefined {
    return conflict.currentVersionOrNullIfMissing ?? undefined;
}

export async function writeExpectingVersion(files: ProjectFileSystem, versions: LoadedFileVersions, path: string, contents: Uint8Array | string, expectedVersion: ProjectFileVersion | undefined): Promise<void> {
    const bytes = projectFileBytes(contents);
    const version = await projectFileVersionOf(bytes);
    await files.write(path, bytes, expectedVersion);
    versions.remember(path, version);
}

export interface SavingDocuments {
    readonly fileVersions: LoadedFileVersions;
    readonly prompts: ChoicePrompts;

    files(): ProjectFileSystem;

    notice(level: EditorNoticeLevel, text: string): void;
}

export type DocumentWriteOutcome = "saved" | "reloadTheirs" | "kept";

export async function writeAskingOnConflict(host: SavingDocuments, path: string, text: string): Promise<DocumentWriteOutcome> {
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
