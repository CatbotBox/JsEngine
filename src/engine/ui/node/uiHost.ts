import {Resource} from "../../core";
import type {Entity} from "../../core";
import type {UiPointerShape} from "../input/uiPointerShape";

export interface UiScreenRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface UiTextInputState {
    readonly caretRect: UiScreenRect;
}

export interface UiClipboardHost {
    readonly nativeEvents: boolean;
    writeText?(text: string): Promise<boolean>;
    setCopyText?(text: string): void;
}

export interface UiTextInputHost {
    setActive(state: UiTextInputState | null): void;
}

export interface UiHostMembers {
    readonly clipboard?: UiClipboardHost;
    readonly textInput?: UiTextInputHost;
    pointerShape?(shape: UiPointerShape): void;
}

const NO_MEMBERS: UiHostMembers = {};

export class UiHost extends Resource {
    public constructor(private readonly _members: UiHostMembers = NO_MEMBERS) {
        super();
    }

    public get clipboard(): UiClipboardHost | undefined {
        return this._members.clipboard;
    }

    public get textInput(): UiTextInputHost | undefined {
        return this._members.textInput;
    }

    public get showsPointerShape(): boolean {
        return this._members.pointerShape !== undefined;
    }

    public pointerShape(shape: UiPointerShape): void {
        this._members.pointerShape?.(shape);
    }
}

export interface UiPointerShapeHook {
    shapeAt(origin: Entity, x: number, y: number): UiPointerShape | undefined;
}

export class UiPointerShapeHooks extends Resource {
    public splitters: UiPointerShapeHook | undefined;
}
