import type {World} from "../../src/engine/core";
import {Input, NO_MODIFIERS} from "../../src/engine/input";
import type {Key} from "../../src/engine/input";

const MAX_SETUP_FRAMES = 6000;
const NO_KEYS: readonly Key[] = [];
const NOT_REPEATED = false;

export type BeforeFrame = (frame: number) => void;

export abstract class PlayedGame {
    public readonly input: Input;
    private held = new Set<Key>();

    protected constructor(public readonly world: World) {
        this.input = world.resources.getOrCreate(Input);
    }

    public abstract run(frames: number): Promise<void>;

    public async runUntil(reached: () => boolean, goal: string): Promise<void> {
        for (let frame = 0; frame < MAX_SETUP_FRAMES; frame++) {
            if (reached()) return;
            await this.run(1);
        }
        throw new Error(`${goal} was not reached within ${MAX_SETUP_FRAMES} frames`);
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public hold(keys: readonly Key[] = NO_KEYS): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
        this.held = next;
    }
}
