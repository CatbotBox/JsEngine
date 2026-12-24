import type {Component, ComponentCtor, Entity, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton, PointerKind} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {LaunchParameters} from "../../../src/engine/project";
import {UiTreeIndex} from "../../../src/engine/ui";
import {screenRectOf} from "../../../docs/scripts/look/screenRect";
import {Reader} from "../../../docs/scripts/shell/reader";
import type {ShownPage} from "../../../docs/scripts/shell/reader";
import {runExampleOnCells, runExampleOnPixels} from "../exampleRun";
import type {ExampleRun, WorldPreparation} from "../exampleRun";
import {drawSketches} from "./sketch";

export type ReaderBackend = "cells" | "pixels";
export type ReaderPicture = "full" | "sketch";

export interface ReaderRunOptions {
    readonly columns: number;
    readonly rows?: number;
    readonly query?: string;
    readonly picture?: ReaderPicture;
    readonly prepare?: WorldPreparation;
}

const READER_PROJECT = ".";
const DEFAULT_ROWS = 40;
const DRAWN_COLUMN_PX = 10;
const DRAWN_ROW_PX = 20;
const TICKS_TO_OPEN = 5;
const TICKS_TO_ANSWER = 12;
const HALF = 0.5;

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

export class ReaderRun {
    public constructor(public readonly run: ExampleRun<unknown>) {
        run.runTicks(TICKS_TO_OPEN);
    }

    public get world(): World {
        return this.run.world;
    }

    public get reader(): Reader {
        return this.world.resources.get(Reader);
    }

    public get shown(): ShownPage {
        return this.reader.shown!;
    }

    public get address(): string | undefined {
        return this.shown.page?.address;
    }

    public component<T extends Component>(entity: Entity, type: ComponentCtor<T>): T {
        return this.world.entityManager.getComponent<T>(entity, type)!;
    }

    public shownWith<T extends Component>(type: ComponentCtor<T>): readonly Entity[] {
        const tree = this.world.resources.get(UiTreeIndex);
        return tree.entities.slice(0, tree.count).filter(entity => this.world.entityManager.hasComponent(entity, type));
    }

    public press(key: Key, modifiers: Partial<Modifiers> = {}): void {
        this.run.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS, ...modifiers});
        this.run.runTicks(1);
        this.run.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS, ...modifiers});
        this.run.runTicks(TICKS_TO_ANSWER);
    }

    public type(text: string): void {
        this.run.input.enqueue({type: "text", text});
        this.run.runTicks(TICKS_TO_ANSWER);
    }

    public click(entity: Entity, pointerKind?: PointerKind): void {
        const pointer = {button: PointerButton.Left, ...this.middleOf(entity), pointerKind, ...NO_MODIFIERS};
        this.run.input.enqueue({type: "pointerMove", ...pointer});
        this.run.input.enqueue({type: "pointerDown", ...pointer});
        this.run.runTicks(1);
        this.run.input.enqueue({type: "pointerUp", ...pointer});
        this.run.runTicks(TICKS_TO_ANSWER);
    }

    public clickWithinTicks({x, y}: ScreenPoint, ticksHeld: number): void {
        const pointer = {button: PointerButton.Left, x, y, ...NO_MODIFIERS};
        this.run.input.enqueue({type: "pointerMove", ...pointer});
        this.run.input.enqueue({type: "pointerDown", ...pointer});
        if (ticksHeld > 0) this.run.runTicks(ticksHeld);
        this.run.input.enqueue({type: "pointerUp", ...pointer});
    }

    public tapWithinOneTick({x, y}: ScreenPoint): void {
        const pointer = {button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS};
        this.run.input.enqueue({type: "pointerDown", ...pointer});
        this.run.input.enqueue({type: "pointerUp", ...pointer});
        this.run.runTicks(TICKS_TO_ANSWER);
    }

    public middleOf(entity: Entity): ScreenPoint {
        return this.pointIn(entity, HALF, HALF);
    }

    public pointIn(entity: Entity, across: number, down: number): ScreenPoint {
        const rect = screenRectOf(this.world, entity), scale = this.world.resources.get(UiTreeIndex).rootScales[0];
        return {x: (rect.x + rect.width * across) * scale, y: (rect.y + rect.height * down) * scale};
    }
}

export async function runReader(backend: ReaderBackend, {columns, rows = DEFAULT_ROWS, query = "", picture = "full", prepare}: ReaderRunOptions): Promise<ReaderRun> {
    const prepareWorld: WorldPreparation = world => {
        world.resources.insert(LaunchParameters.fromQuery(query));
        world.resources.getOrCreate(Input);
        if (picture === "sketch") drawSketches(world);
        prepare?.(world);
    };
    return new ReaderRun(backend === "cells"
        ? await runExampleOnCells(READER_PROJECT, {columns, rows}, prepareWorld)
        : await runExampleOnPixels(READER_PROJECT, {widthPx: columns * DRAWN_COLUMN_PX, heightPx: rows * DRAWN_ROW_PX}, prepareWorld));
}
