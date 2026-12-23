import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {KEYBOARD_FOCUS, UiEvents, UiFocus, UiNumberField, UiState} from "@jsengine/engine/ui";
import {rectOf, rowsToSee} from "../page/pagePosition";
import {TouchScroll} from "../page/touchScroll";
import {readerOf} from "../shell/reader";
import type {Reader, ShownPage} from "../shell/reader";
import {ReaderSystem} from "../shell/readerSystem";
import type {LiveKey} from "./liveKey";
import {ReaderLiveWorldSystem} from "./liveWorldSystem";
import {liveWorldsOf} from "./liveWorlds";
import {shownPartOf} from "./worldSight";

const SEEN_ENOUGH = 0.5;

export class ReaderLiveValueSystem extends ReaderSystem {
    private _scrubbed: Entity = NULL_ENTITY;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderLiveWorldSystem];
    }

    onUpdate(): void {
        const reader = readerOf(this.world), {shown} = reader;
        if (shown === undefined) return;
        const {keys, texts} = shown.built;
        if (keys.size === 0) return;
        if (!this.world.resources.getOrCreate(TouchScroll).isDragging) this.takeEvents(reader, shown);
        for (const key of keys.values()) key.update();
        for (const text of texts) text.update();
    }

    private takeEvents(reader: Reader, shown: ShownPage): void {
        const events = this.world.resources.get(UiEvents), {keys} = shown.built;
        if (events.of("press").length > 0) this._scrubbed = NULL_ENTITY;
        for (const {target} of events.of("change")) this.change(target, keys.get(target));
        for (const {target, button} of events.of("click")) {
            const key = button === PointerButton.Left ? keys.get(target) : undefined;
            if (key !== undefined) this.press(reader, shown, key);
        }
    }

    private change(face: Entity, key: LiveKey | undefined): void {
        if (key?.role.kind !== "value") return;
        key.role.value.change(this.entityManager.getComponent<UiNumberField>(face, UiNumberField)!.value);
        if (this.entityManager.getComponent<UiState>(face, UiState)?.pressed === true) this._scrubbed = face;
    }

    private press(reader: Reader, shown: ShownPage, {role, face, world, takesSideways}: LiveKey): void {
        if (role.kind === "press") {
            liveWorldsOf(this.world).worlds[world]?.pressAction(role.action);
            this.showWorld(reader, shown, world);
        } else if (!takesSideways) {
            role.value.changeToNext();
        } else if (this._scrubbed !== face && !this.world.resources.getOrCreate(TouchScroll).isSideways) {
            this.world.resources.getOrCreate(UiFocus).focus(face, KEYBOARD_FOCUS);
        }
    }

    private showWorld(reader: Reader, {scroller, built}: ShownPage, index: number): void {
        const surface = built.worlds[index]?.surface, view = rectOf(this.world, scroller), rect = surface === undefined ? undefined : rectOf(this.world, surface);
        if (view === undefined || rect === undefined || shownPartOf(view, rect) >= SEEN_ENOUGH) return;
        reader.wantedRows = rowsToSee(this.world, scroller, rect);
    }
}
