import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiEvents, UiFocus, UiTextField} from "@jsengine/engine/ui";
import {TouchScroll} from "../page/touchScroll";
import type {LiveKey} from "./liveKey";
import type {SettableValue} from "./liveField";
import type {LiveValue} from "./liveValue";

const PAUSE_MS = 600;
const NOTHING = "";
const ENDS_IN_A_DIGIT = /\d$/;

function finishedNumber(text: string): number | undefined {
    const typed = text.trim(), number = Number(typed);
    return ENDS_IN_A_DIGIT.test(typed) && Number.isFinite(number) && number !== 0 ? number : undefined;
}

export class NumberTyping {
    private _face: Entity = NULL_ENTITY;
    private _text = NOTHING;
    private _wantedBefore: SettableValue | undefined;
    private _pauseMs = 0;
    private _isWaiting = false;

    public constructor(private readonly world: World) {
    }

    public update(keys: ReadonlyMap<Entity, LiveKey>): void {
        const events = this.world.resources.get(UiEvents), {focused} = this.world.resources.getOrCreate(UiFocus);
        for (const {target} of events.of("cancel")) if (target === this._face) this.valueOf(keys, target)?.want(this._wantedBefore);
        for (const {target} of events.of("submit")) this.submit(keys, target);
        if (focused !== this._face) this.begin(focused, keys);
        const value = this.valueOf(keys, focused), text = this.textOf(focused);
        if (value === undefined || text === undefined) return;
        if (text !== this._text) {
            this._text = text;
            this._pauseMs = 0;
            this._isWaiting = true;
        }
        if (!this._isWaiting) return;
        this._pauseMs += this.world.time.deltaTimeMs;
        if (this._pauseMs < PAUSE_MS) return;
        this._isWaiting = false;
        const number = finishedNumber(text);
        if (number !== undefined) value.change(number);
    }

    private submit(keys: ReadonlyMap<Entity, LiveKey>, face: Entity): void {
        const value = this.valueOf(keys, face), text = this.textOf(face);
        if (value === undefined || text === undefined) return;
        if (text.trim() === NOTHING) value.want(undefined);
        if (face === this._face) this.begin(face, keys);
        const {resources} = this.world;
        if (resources.getOrCreate(TouchScroll).wasPressedByTouch) resources.getOrCreate(UiFocus).blur();
    }

    private begin(face: Entity, keys: ReadonlyMap<Entity, LiveKey>): void {
        this._face = face;
        this._text = this.textOf(face) ?? NOTHING;
        this._wantedBefore = this.valueOf(keys, face)?.wanted;
        this._isWaiting = false;
    }

    private valueOf(keys: ReadonlyMap<Entity, LiveKey>, face: Entity): LiveValue | undefined {
        const key = keys.get(face);
        return key?.role.kind === "value" && key.takesSideways ? key.role.value : undefined;
    }

    private textOf(face: Entity): string | undefined {
        const {entityManager} = this.world;
        return entityManager.exists(face) ? entityManager.getComponent<UiTextField>(face, UiTextField)?.text : undefined;
    }
}
