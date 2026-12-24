import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {KEYBOARD_FOCUS, UiEvents, UiFocus, UiKeyHandlers, UiNumberField, UiState} from "@jsengine/engine/ui";
import {TouchScroll} from "../page/touchScroll";
import {readerOf} from "../shell/reader";
import type {Reader, ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import {ColourTurning} from "./colourTurning";
import type {LiveKey} from "./liveKey";
import {ReaderLiveWorldSystem} from "./liveWorldSystem";
import {liveWorldsOf} from "./liveWorlds";
import {scrollToWorld} from "./showWorld";
import {ValueTyping} from "./valueTyping";

export class ReaderLiveValueSystem extends ReaderSystem {
    private _scrubbed: Entity = NULL_ENTITY;
    private _typing!: ValueTyping;
    private _turning!: ColourTurning;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderLiveWorldSystem];
    }

    protected override onCreate(): void {
        super.onCreate();
        this._typing = new ValueTyping(this.world);
        this._turning = new ColourTurning(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._turning);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._turning);
    }

    onUpdate(): void {
        const reader = readerOf(this.world), {shown} = reader;
        if (shown === undefined) return;
        const {keys, texts} = shown.built;
        if (keys.size === 0) return;
        if (!this.world.resources.getOrCreate(TouchScroll).isDragging) this.takeEvents(reader, shown);
        this._typing.update(keys);
        for (const key of keys.values()) key.update();
        for (const text of texts) text.update();
    }

    private takeEvents(reader: Reader, shown: ShownPage): void {
        const events = this.world.resources.get(UiEvents), {keys} = shown.built;
        if (events.of("press").length > 0) this._scrubbed = NULL_ENTITY;
        for (const {target} of events.of("change")) this.change(target, keys.get(target));
        this._scrubbed = this._turning.turnByDrag() ?? this._scrubbed;
        for (const {target, button} of events.of("click")) {
            const key = button === PointerButton.Left ? keys.get(target) : undefined;
            if (key !== undefined) this.press(reader, key);
        }
    }

    private change(face: Entity, key: LiveKey | undefined): void {
        if (key?.role.kind !== "value") return;
        key.role.value.change(this.entityManager.getComponent<UiNumberField>(face, UiNumberField)!.value);
        if (this.entityManager.getComponent<UiState>(face, UiState)?.pressed === true) this._scrubbed = face;
    }

    private press(reader: Reader, {role, face, world, takesSideways}: LiveKey): void {
        if (role.kind === "press") {
            liveWorldsOf(this.world).worlds[world]?.pressAction(role.action);
            scrollToWorld(this.world, reader, world);
        } else if (!takesSideways) {
            role.value.changeToNext();
        } else if (this._scrubbed !== face && !this.world.resources.getOrCreate(TouchScroll).isSideways) {
            this.world.resources.getOrCreate(UiFocus).focus(face, KEYBOARD_FOCUS);
        }
    }
}
