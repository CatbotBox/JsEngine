import type {MoveFilesResult} from "../../project/projectFileMoves";
import type {ProjectEntry} from "../../project/projectFileSystem";
import type {ProjectFileUses} from "../../project/projectFileUses";
import type {EditorRequest, EditorResultOf} from "../../editorProtocol";
import type {ProjectFileOperations} from "../fileUndo";
import {EntityRefs} from "../undoStack";
import type {EditorRequester, MergeableCommand, UndoCommand, UndoContext} from "../undoStack";
import type {BlueprintSnapshot} from "./blueprintShownGraph";

export interface BlueprintStateTarget {
    restore(snapshot: BlueprintSnapshot): void;
}

const DETACHED_TEXT = "A blueprint's undo history touches only its own graph, never the world or project files";

function detached(): never {
    throw new Error(DETACHED_TEXT);
}

class DetachedRequester implements EditorRequester {
    public request<R extends EditorRequest>(): Promise<EditorResultOf<R>> {
        return detached();
    }
}

class DetachedFiles implements ProjectFileOperations {
    public list(): Promise<readonly ProjectEntry[]> {
        return detached();
    }

    public read(): Promise<Uint8Array> {
        return detached();
    }

    public write(): Promise<void> {
        return detached();
    }

    public remove(): Promise<void> {
        return detached();
    }

    public move(): Promise<MoveFilesResult> {
        return detached();
    }

    public usesOf(): Promise<ProjectFileUses> {
        return detached();
    }

    public makeDirectory(): Promise<void> {
        return detached();
    }
}

export function detachedUndoContext(): UndoContext {
    return {client: new DetachedRequester(), refs: new EntityRefs(), files: new DetachedFiles()};
}

export class BlueprintStateCommand implements MergeableCommand {
    public constructor(public readonly label: string, private readonly target: BlueprintStateTarget, public readonly before: BlueprintSnapshot, public readonly after: BlueprintSnapshot) {
    }

    public undo(): Promise<void> {
        this.target.restore(this.before);
        return Promise.resolve();
    }

    public redo(): Promise<void> {
        this.target.restore(this.after);
        return Promise.resolve();
    }

    public mergedWith(later: UndoCommand): UndoCommand | undefined {
        if (!(later instanceof BlueprintStateCommand) || later.target !== this.target) return undefined;
        return new BlueprintStateCommand(this.label, this.target, this.before, later.after);
    }
}
