import type {Entity, World} from "@jsengine/engine/core";
import {Input, Key, PointerButton, PointerKind} from "@jsengine/engine/input";
import type {InputEvent, PointerPosition} from "@jsengine/engine/input";
import {isTabTraversal, KEYBOARD_FOCUS, NOT_IN_TREE, POINTER_FOCUS, UiEvents, UiFocus, UiInteractable, UiRect, UiState, UiTreeIndex} from "@jsengine/engine/ui";
import {NO_WORLD} from "../flow/inlineText";
import {writeInto} from "../look/writeInto";
import {TouchScroll} from "../page/touchScroll";
import {WorldSurface} from "./components";
import type {LiveWorld} from "./liveWorld";
import {endsWithPointerUp} from "./pointerEvents";
import type {SceneInputFrame} from "./sceneInput";

const NO_BUTTONS: ReadonlySet<PointerButton> = new Set();

function isPointerEvent(event: InputEvent): event is Extract<InputEvent, {readonly type: "pointerDown" | "pointerMove" | "pointerUp"}> {
    return event.type === "pointerDown" || event.type === "pointerMove" || event.type === "pointerUp";
}

export class WorldPointing {
    private readonly _events: InputEvent[] = [];
    private readonly _touchMoves: InputEvent[] = [];
    private readonly _keys = new Set<InputEvent>();
    private readonly _buttons = new Set<PointerButton>();
    private _pressed: LiveWorld | undefined;
    private _tapped: LiveWorld | undefined;
    private _tappedAt: PointerPosition = {x: 0, y: 0};
    private _isTouch = false;
    private _isPointerUp = false;
    private _isPointerHeld = false;

    public constructor(private readonly world: World) {
    }

    public update(worlds: readonly LiveWorld[]): void {
        const {resources} = this.world, events = resources.get(UiEvents), focus = resources.getOrCreate(UiFocus), {events: input} = resources.get(Input);
        this.readInput(input);
        if (this._isPointerUp) this.takeTap(worlds, events);
        this.takePresses(worlds, events, focus);
        if (endsWithPointerUp(input)) this.takeTap(worlds, events);
        this.takeClicks(worlds, events);
        for (const live of worlds) this.feed(live, focus);
    }

    private readInput(events: readonly InputEvent[]): void {
        this._events.length = 0;
        this._touchMoves.length = 0;
        this._keys.clear();
        this._isPointerUp = false;
        for (const event of events) {
            if (isPointerEvent(event)) {
                this._isTouch = event.pointerKind === PointerKind.Touch;
                this._isPointerUp ||= event.type === "pointerUp";
                if (event.type !== "pointerMove") this._isPointerHeld = event.type === "pointerDown";
                if (event.type === "pointerDown") this._tappedAt = event;
                if (this._isTouch && event.type !== "pointerUp") this._touchMoves.push({...event, type: "pointerMove"});
                if (this._isTouch) continue;
            }
            if (event.type === "keyDown" && event.key !== Key.Escape && !isTabTraversal(event)) this._keys.add(event);
            this._events.push(event);
        }
    }

    private worldOf(worlds: readonly LiveWorld[], entity: Entity): LiveWorld | undefined {
        const {entityManager} = this.world;
        return entityManager.exists(entity) ? worlds[entityManager.getComponent<WorldSurface>(entity, WorldSurface)?.world ?? NO_WORLD] : undefined;
    }

    private takePresses(worlds: readonly LiveWorld[], events: UiEvents, focus: UiFocus): void {
        this._buttons.clear();
        this._pressed = undefined;
        for (const {target, origin, button} of events.of("press")) {
            const live = target === origin ? this.worldOf(worlds, target) : undefined;
            if (live === undefined) continue;
            if (this._isTouch) {
                this._tapped = live;
                continue;
            }
            this._pressed = live;
            this._buttons.add(button);
            live.touch();
            if (live.form !== "box") continue;
            live.hasKeys = true;
            focus.focus(target, POINTER_FOCUS);
        }
    }

    private takeTap(worlds: readonly LiveWorld[], events: UiEvents): void {
        const live = this._tapped, touch = this.world.resources.getOrCreate(TouchScroll);
        if (live === undefined) return;
        this._tapped = undefined;
        const isReleased = events.of("release").some(({target}) => this.worldOf(worlds, target) === live), frame = this.frameOf(live);
        if (!isReleased || touch.isDragging || frame === undefined || live.run?.isLive !== true) return;
        live.touch();
        live.run.input.tap(this._tappedAt, frame);
    }

    private takeClicks(worlds: readonly LiveWorld[], events: UiEvents): void {
        if (this._isPointerUp) return;
        for (const {target} of events.of("click")) {
            const live = this.worldOf(worlds, target);
            if (live?.form === "box") live.hasKeys = true;
        }
    }

    private feed(live: LiveWorld, focus: UiFocus): void {
        const {entityManager} = this.world, surface = live.place?.surface;
        if (surface === undefined) return;
        const interactable = entityManager.getComponent<UiInteractable>(surface, UiInteractable)!, hadKeys = interactable.keys;
        if (live.hasKeys && focus.focused !== surface) live.hasKeys = false;
        if (hadKeys && live.hasKeys && this.isEscaped()) {
            live.hasKeys = false;
            focus.focus(surface, KEYBOARD_FOCUS);
        }
        if (hadKeys !== live.hasKeys) writeInto(this.world, surface, UiInteractable, {keys: live.hasKeys, click: !live.hasKeys});
        this.forward(live, surface, hadKeys && live.hasKeys);
    }

    private forward(live: LiveWorld, surface: Entity, hasKeys: boolean): void {
        const {run} = live, state = this.world.entityManager.getComponent<UiState>(surface, UiState), isTouched = this._isTouch && live === this._tapped && live.form === "strip";
        const isHovered = isTouched || !this._isTouch && (live.form === "page" || state?.hovered === true);
        if (run === undefined || !run.isLive) return;
        const isFed = isHovered || hasKeys || !this._isTouch && state?.pressed === true || run.input.isFed && this._isPointerHeld;
        if (!isFed && !run.input.isFed) return;
        run.input.isFed = isFed;
        const frame = this.frameOf(live);
        if (frame === undefined) return;
        if (hasKeys && this._keys.size > 0) live.touch();
        run.input.forward({
            ...frame, events: isTouched ? this._touchMoves : this._events, hovered: isHovered, focused: hasKeys, acceptedKeys: this._keys,
            pressedButtons: live === this._pressed ? this._buttons : NO_BUTTONS,
        });
    }

    private frameOf({place}: LiveWorld): Pick<SceneInputFrame, "rect" | "uiScale"> | undefined {
        const tree = this.world.resources.tryGet(UiTreeIndex), node = place === undefined ? NOT_IN_TREE : tree?.indexOf(place.surface) ?? NOT_IN_TREE;
        if (tree === undefined || place === undefined || node === NOT_IN_TREE) return undefined;
        return {rect: this.world.entityManager.getComponent<UiRect>(place.surface, UiRect)!, uiScale: tree.scaleOf(node)};
    }

    private isEscaped(): boolean {
        for (const event of this._events) if (event.type === "keyDown" && event.key === Key.Escape) return true;
        return false;
    }
}
