import type {EditorOp, EditorRequest, EditorResultOf} from "../editorProtocol";
import {BROKEN_CODE_NOTICE, LOOKING_ONLY_NOTICE} from "./projectLibraryTexts";
import type {EditorRequester} from "./undoStack";

export const READ_ONLY_GUEST_REASON = "Read-only guest";
export const GUEST_BADGE_TEXT = "Guest";
export const GUEST_EDIT_REFUSED = `${READ_ONLY_GUEST_REASON}: you follow this session and can play the game locally, but cannot change the project`;
export const GUEST_JOINED_NOTICE = "You joined as a read-only guest: you see every edit as it happens, can chat and play the game locally, but cannot change the project";

export interface ReadOnlyTexts {
    readonly reason: string;
    readonly refusal: string;
    readonly notice: string;
}

export const GUEST_TEXTS: ReadOnlyTexts = {reason: READ_ONLY_GUEST_REASON, refusal: GUEST_EDIT_REFUSED, notice: GUEST_JOINED_NOTICE};
export const WITHOUT_CODE_TEXTS: ReadOnlyTexts = {reason: "The project's code does not run", refusal: LOOKING_ONLY_NOTICE, notice: LOOKING_ONLY_NOTICE};
export const BROKEN_CODE_TEXTS: ReadOnlyTexts = {reason: "The project's code does not build", refusal: BROKEN_CODE_NOTICE, notice: BROKEN_CODE_NOTICE};

const GUEST_WRITING_OPS: ReadonlySet<EditorOp> = new Set<EditorOp>([
    "setField", "setFields", "paintTiles", "addComponent", "removeComponent", "createEntity", "destroyEntity", "setEnabled", "renameEntity", "setParent", "renumberSubtree",
    "instantiateEntities", "revertPrefabInstance", "applyPrefabInstance", "updatePrefabInstances", "setResourceField", "addResource", "removeResource",
]);

export function isGuestWritingOp(op: EditorOp): boolean {
    return GUEST_WRITING_OPS.has(op);
}

export class GuestRequester implements EditorRequester {
    public constructor(public readonly inner: EditorRequester, private readonly texts: ReadOnlyTexts) {
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        if (isGuestWritingOp(request.op)) return Promise.reject(new Error(this.texts.refusal));
        return this.inner.request(request);
    }
}
