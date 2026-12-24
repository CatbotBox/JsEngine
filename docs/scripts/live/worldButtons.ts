import type {Entity, World} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {KEYBOARD_FOCUS, UiEvents, UiFocus} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import {readerLookOf} from "../look/readerLook";
import {BUTTON_INK, RAISED_BUTTON_INK} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import {TouchScroll} from "../page/touchScroll";
import {WorldAction, WorldButton} from "./components";
import type {LiveWorld} from "./liveWorld";
import {endsWithPointerUp} from "./pointerEvents";

const CHOSEN = {fill: "link", activeFill: "link"};
const CHOSEN_TEXT = "page";

export class WorldButtons {
    private _held: LiveWorld | undefined;

    public constructor(private readonly world: World) {
    }

    public update(worlds: readonly LiveWorld[]): void {
        const {resources} = this.world, events = resources.get(UiEvents), isScrolling = resources.getOrCreate(TouchScroll).isDragging;
        if (this._held !== undefined && (isScrolling || events.of("release").length > 0)) this.letGo();
        if (!isScrolling) {
            for (const {target} of events.of("press")) this.hold(worlds, target);
            for (const {target, button} of events.of("click")) if (button === PointerButton.Left) this.press(worlds, target);
        }
        if (endsWithPointerUp(resources.get(Input).events)) this.letGo();
        for (const live of worlds) if (live.sides !== undefined) this.showChosen(live, live.sides.chosen);
    }

    private buttonAt(entity: Entity): Readonly<WorldButton> | undefined {
        const {entityManager} = this.world;
        return entityManager.exists(entity) ? entityManager.getComponent<WorldButton>(entity, WorldButton) : undefined;
    }

    private hold(worlds: readonly LiveWorld[], target: Entity): void {
        const button = this.buttonAt(target);
        if (button?.action !== WorldAction.Hold) return;
        this._held = worlds[button.world];
        this._held?.hold(button.subject);
    }

    private letGo(): void {
        this._held?.hold(undefined);
        this._held = undefined;
    }

    private press(worlds: readonly LiveWorld[], target: Entity): void {
        const button = this.buttonAt(target), live = button === undefined ? undefined : worlds[button.world];
        if (button === undefined || live === undefined) return;
        if (button.action === WorldAction.Reset) this.reset(live, target);
        if (button.action === WorldAction.Pause) live.isPaused = !live.isPaused;
        if (button.action === WorldAction.Fold) live.isFolded = !live.isFolded;
        if (button.action !== WorldAction.ShowDrawing) return;
        live.wake();
        live.sides?.choose(live.drawings.findIndex(drawing => drawing === button.subject), readerLookOf(this.world).movesLess ? "atOnce" : "glides");
    }

    private reset(live: LiveWorld, target: Entity): void {
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (focus.focused === target && focus.focusVisible && live.place !== undefined) focus.focus(live.place.surface, KEYBOARD_FOCUS);
        live.reset();
    }

    private showChosen({place}: LiveWorld, chosen: number): void {
        if (place === undefined) return;
        for (const [index, {entity, label}] of place.choices.entries()) {
            const look = index === chosen ? CHOSEN : RAISED_BUTTON_INK;
            if (this.world.entityManager.getComponent<Ink>(entity, Ink)!.fill === look.fill) continue;
            writeInto(this.world, entity, Ink, look);
            writeInto(this.world, label, Ink, {text: index === chosen ? CHOSEN_TEXT : BUTTON_INK.text});
        }
    }
}
