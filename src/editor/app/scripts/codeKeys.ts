import type {Entity, World} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {EditorAppCodeFind, EditorAppCodeView} from "./codeComponents";
import type {CodeFindActionName} from "./codeComponents";
import {openFinding} from "./codeFinding";
import type {EditorAppCode} from "./editorAppCode";
import {isWithinMarked} from "./entityAncestry";

const CONSUMED = true;
const NOT_CONSUMED = false;

export class EditorAppCodeKeys implements UiKeyHandler {
    public constructor(private readonly _world: World, private readonly _code: () => EditorAppCode, private readonly _run: (action: CodeFindActionName) => void) {
    }

    public keyDown({key, ctrl, shift, alt, meta}: KeyDownEvent, focused: Entity): boolean {
        if (alt || meta || !isWithinMarked(this._world, focused, EditorAppCodeView)) return NOT_CONSUMED;
        if (ctrl && (key === Key.F || key === Key.H)) {
            openFinding(this._code());
            return CONSUMED;
        }
        const inFind = isWithinMarked(this._world, focused, EditorAppCodeFind);
        if (key === Key.F3 || (inFind && key === Key.Enter)) {
            this._run(shift ? "previous" : "next");
            return CONSUMED;
        }
        if (!inFind || key !== Key.Escape) return NOT_CONSUMED;
        this._run("close");
        return CONSUMED;
    }
}
