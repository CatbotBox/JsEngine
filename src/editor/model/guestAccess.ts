import type {EditorOp, EditorRequest, EditorResultOf} from "../editorProtocol";
import type {EditorRequester} from "./undoStack";

export const READ_ONLY_GUEST_REASON = "Read-only guest";
export const GUEST_BADGE_TEXT = "Guest";
export const GUEST_EDIT_REFUSED = `${READ_ONLY_GUEST_REASON}: you follow this session and can play the game locally, but cannot change the project`;
export const GUEST_JOINED_NOTICE = "You joined as a read-only guest: you see every edit as it happens, can chat and play the game locally, but cannot change the project";

const GUEST_WRITING_OPS: ReadonlySet<EditorOp> = new Set<EditorOp>([
    "setField", "setFields", "addComponent", "removeComponent", "createEntity", "destroyEntity", "setEnabled", "renameEntity", "setParent", "renumberSubtree",
    "duplicateEntities", "instantiateEntities", "revertPrefabInstance", "applyPrefabInstance", "updatePrefabInstances", "setResourceField", "addResource", "removeResource",
]);

export function isGuestWritingOp(op: EditorOp): boolean {
    return GUEST_WRITING_OPS.has(op);
}

export class GuestRequester implements EditorRequester {
    public constructor(public readonly inner: EditorRequester) {
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        if (isGuestWritingOp(request.op)) return Promise.reject(new Error(GUEST_EDIT_REFUSED));
        return this.inner.request(request);
    }
}
