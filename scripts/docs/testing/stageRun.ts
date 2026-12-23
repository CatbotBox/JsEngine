import type {Component, ComponentCtor, Entity, World} from "../../../src/engine/core";
import {destroyWithDescendants} from "../../../src/engine/translation";
import {UiText, UiTreeIndex} from "../../../src/engine/ui";
import {UiLines} from "../../../src/engine/ui/lines";
import {UiRichTextLink} from "../../../src/engine/ui/richText";
import {Key, NO_MODIFIERS, PointerButton} from "../../../src/engine/input";
import type {PointerKind} from "../../../src/engine/input";
import {drawsShapes} from "../../../docs/scripts/look/readerMetrics";
import {screenRectOf} from "../../../docs/scripts/look/screenRect";
import {StageButton} from "../../../docs/scripts/stage/components";
import type {StageAction} from "../../../docs/scripts/stage/components";
import {componentLinkTo} from "../../../docs/scripts/stage/componentLinks";
import {ENABLED_ENTITIES} from "../../../docs/scripts/stage/exampleRun";
import {stageOf} from "../../../docs/scripts/stage/stage";
import type {Stage} from "../../../docs/scripts/stage/stage";
import type {StageSlot} from "../../../docs/scripts/stage/stageSlot";
import type {ReaderRun} from "./readerRun";

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

export interface ScreenBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

const MOST_TICKS_TO_START = 400;
const LINES_PER_FRAME = 4;
const LINES_PER_UNDERLINE = 1;
const NUMBERS_PER_LINE = 4;
const DRAG_STEPS = 4;
const TICKS_TO_ANSWER = 3;
const MOST_KEY_PRESSES = 120;
const ROWS_KEPT_FREE = 3;
const HALF = 0.5;

export type WordPlace = "first" | "last";

export class StageRun {
    public constructor(public readonly reading: ReaderRun) {
    }

    public get stage(): Stage {
        return stageOf(this.reading.world);
    }

    public get slot(): StageSlot {
        return this.stage.slot!;
    }

    public get child(): World {
        return this.slot.example.running!.child;
    }

    public get message(): string {
        return this.reading.component(this.slot.panel.message, UiText).text;
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.reading.run.runTicks(1);
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }

    public async start(): Promise<void> {
        await this.until(() => this.stage.slot?.example.running?.hasPicture === true);
        await this.run(TICKS_TO_ANSWER);
    }

    public async until(isReached: () => boolean): Promise<void> {
        for (let tick = 0; tick < MOST_TICKS_TO_START && !isReached(); tick++) await this.run(1);
        if (!isReached()) throw new Error("this did not happen");
    }

    public with(component: string): readonly Entity[] {
        const run = this.slot.example.running!;
        return run.entitiesWith(run.registry!.byName(component)!.ctor, ENABLED_ENTITIES);
    }

    public valuesOf(component: string, field: string): readonly unknown[] {
        const {ctor} = this.slot.example.running!.registry!.byName(component)!;
        return this.with(component).map(entity => (this.child.entityManager.getComponent(entity, ctor as ComponentCtor<Component>) as unknown as Readonly<Record<string, unknown>>)[field]);
    }

    public buttonOf(action: StageAction, subject = ""): Entity {
        const found = this.reading.shownWith(StageButton).find(entity => {
            const button = this.reading.component(entity, StageButton);
            return button.action === action && button.subject === subject;
        });
        if (found === undefined) throw new Error(`no button ${action} ${subject} is shown`);
        return found;
    }

    public async pressButton(action: StageAction, subject = ""): Promise<void> {
        this.reading.click(this.buttonOf(action, subject));
        await this.run(TICKS_TO_ANSWER);
    }

    public wordOf(component: string, place: WordPlace = "first"): Entity {
        const found = this.reading.shownWith(UiRichTextLink).filter(entity => this.reading.component(entity, UiRichTextLink).link === componentLinkTo(component)).at(place === "first" ? 0 : -1);
        if (found === undefined) throw new Error(`the text does not name ${component}`);
        return found;
    }

    public async seeWord(component: string, place?: WordPlace): Promise<Entity> {
        const word = this.wordOf(component, place), {page} = this.reading.shown.layout;
        const isSeen = (): boolean => {
            const {y, height} = screenRectOf(this.reading.world, word);
            return y > ROWS_KEPT_FREE && y + height < page.height - ROWS_KEPT_FREE;
        };
        for (let press = 0; press < MOST_KEY_PRESSES && !isSeen(); press++) this.reading.press(Key.Down);
        await this.run(TICKS_TO_ANSWER);
        return word;
    }

    public async hover(entity: Entity): Promise<void> {
        this.reading.run.input.enqueue({type: "pointerMove", ...this.reading.middleOf(entity), ...NO_MODIFIERS});
        await this.run(TICKS_TO_ANSWER);
    }

    public async seeStage(): Promise<void> {
        for (let press = 0; press < MOST_KEY_PRESSES && this.slot.visiblePart < 1; press++) this.reading.press(Key.Down);
        await this.run(TICKS_TO_ANSWER);
    }

    public async hold(key: Key, ticks: number): Promise<void> {
        const {input} = this.reading.run;
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        await this.run(ticks);
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        await this.run(1);
    }

    public async slideTo(control: number, part: number, pointerKind?: PointerKind): Promise<void> {
        const {entity} = this.slot.panel.controls[control].slider, {world} = this.reading, from = this.reading.middleOf(entity);
        const width = screenRectOf(world, entity).width * world.resources.get(UiTreeIndex).rootScales[0];
        await this.dragTo(from, {x: from.x + (part - HALF) * width, y: from.y}, pointerKind);
    }

    public async dragTo(from: ScreenPoint, to: ScreenPoint, pointerKind?: PointerKind): Promise<void> {
        const {input} = this.reading.run, pointer = {button: PointerButton.Left, pointerKind, ...NO_MODIFIERS};
        input.enqueue({type: "pointerMove", ...from, ...pointer});
        input.enqueue({type: "pointerDown", ...from, ...pointer});
        await this.run(1);
        for (let step = 1; step <= DRAG_STEPS; step++) {
            input.enqueue({type: "pointerMove", x: from.x + (to.x - from.x) * step / DRAG_STEPS, y: from.y + (to.y - from.y) * step / DRAG_STEPS, ...pointer});
            await this.run(1);
        }
        input.enqueue({type: "pointerUp", ...to, ...pointer});
        await this.run(TICKS_TO_ANSWER);
    }

    public get marks(): readonly ScreenBox[] {
        const {marks} = this.slot, {count, points} = this.reading.component(marks, UiLines), place = screenRectOf(this.reading.world, marks);
        const linesPerMark = drawsShapes(this.reading.world) ? LINES_PER_FRAME : LINES_PER_UNDERLINE;
        const boxes = new Map<string, ScreenBox>();
        for (let line = 0; line < count; line += linesPerMark) {
            const [left, bottom, right] = points.slice(line * NUMBERS_PER_LINE), top = linesPerMark === LINES_PER_FRAME ? points[(line + 1) * NUMBERS_PER_LINE + 1] : bottom;
            boxes.set([left, top, right, bottom].join(" "), {left: place.x + left, top: place.y + top, right: place.x + right, bottom: place.y + bottom});
        }
        return [...boxes.values()];
    }

    public destroy(entity: Entity): void {
        destroyWithDescendants(this.child, this.child.entityManager, entity);
    }
}
