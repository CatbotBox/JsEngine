import type {Entity, World} from "@jsengine/engine/core";
import type {UiEvent} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {EditorAppLook} from "./editorAppLook";
import type {FileReadings} from "./fileReadings";
import type {UiTreeBuilder} from "./uiTreeBuilder";

export interface FileSectionBuild {
    readonly world: World;
    readonly tree: UiTreeBuilder;
    readonly look: EditorAppLook;
    readonly workspace: EditorWorkspace;
    readonly readings: FileReadings;
    readonly parent: Entity;
    readonly path: string;
    readonly sizeBytes: number;
}

export interface FileSection {
    handle(event: UiEvent): void;

    refresh(): void;

    dispose?(): void;
}

export type FileSectionFactory = (build: FileSectionBuild) => FileSection;
