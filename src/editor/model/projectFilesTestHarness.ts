import type {ProjectFileOperations} from "./fileUndo";
import {EntityRefs, UndoStack} from "./undoStack";
import type {EditorRequester} from "./undoStack";

const NO_WORLD = {} as EditorRequester;

export function undoStackOver(files: ProjectFileOperations): UndoStack {
    return new UndoStack({client: NO_WORLD, refs: new EntityRefs(), files});
}
