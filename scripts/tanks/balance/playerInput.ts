import {Key, NO_MODIFIERS} from "../../../src/engine/input";
import type {Input} from "../../../src/engine/input";
import type {PlayerCommand} from "./policies/playerPolicy";

const NO_KEYS: readonly Key[] = [];
const STILL = 0;

export class PlayerInput {
    private held = new Set<Key>();
    private readonly wanted: Key[] = [];

    public constructor(private readonly input: Input) {
    }

    public apply(command: Readonly<PlayerCommand>): void {
        const wanted = this.wanted;
        wanted.length = 0;
        if (command.drive > STILL) wanted.push(Key.W);
        else if (command.drive < STILL) wanted.push(Key.S);
        if (command.turn > STILL) wanted.push(Key.D);
        else if (command.turn < STILL) wanted.push(Key.A);
        if (command.fire) wanted.push(Key.Space);
        this.hold(wanted);
    }

    public release(): void {
        this.hold(NO_KEYS);
    }

    private hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }
}
