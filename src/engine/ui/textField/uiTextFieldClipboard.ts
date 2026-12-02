import type {World} from "../../core";
import type {TextEditing} from "../text/textEditing";
import {UiClipboard} from "../input/uiClipboard";
import {UiHost} from "../node/uiHost";
import type {UiClipboardHost} from "../node/uiHost";

const CONSUMED = true;
const NOT_CONSUMED = false;

export class UiTextFieldClipboard {
    public constructor(private readonly _world: World) {
    }

    public copy(editing: TextEditing): boolean {
        if (!editing.hasSelection) return NOT_CONSUMED;
        if (!this.hostSendsClipboardEvents()) this.write(editing.selectedText);
        return CONSUMED;
    }

    public cut(editing: TextEditing): boolean {
        if (!editing.hasSelection) return NOT_CONSUMED;
        if (this.hostSendsClipboardEvents()) return CONSUMED;
        this.write(editing.selectedText);
        editing.deleteSelection();
        return CONSUMED;
    }

    public paste(editing: TextEditing): boolean {
        if (!this.hostSendsClipboardEvents()) editing.paste(this._world.resources.getOrCreate(UiClipboard).text);
        return CONSUMED;
    }

    private host(): UiClipboardHost | undefined {
        return this._world.resources.tryGet(UiHost)?.clipboard;
    }

    private hostSendsClipboardEvents(): boolean {
        return this.host()?.nativeEvents === true;
    }

    private write(text: string): void {
        this._world.resources.getOrCreate(UiClipboard).text = text;
        this.host()?.writeText?.(text);
    }
}
