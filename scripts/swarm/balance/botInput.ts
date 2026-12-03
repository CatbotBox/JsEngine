import {Input, Key, NO_MODIFIERS, PointerButton} from "../../../src/engine/input";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../../src/engine/rendering";
import type {WorldViewRect} from "../../../src/engine/rendering";
import type {BotDecision} from "./bot";
import {OCTANTS, STAY} from "./steering";

const MOVE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.D], [Key.D, Key.S], [Key.S], [Key.A, Key.S],
    [Key.A], [Key.A, Key.W], [Key.W], [Key.D, Key.W],
];
const NO_KEYS: readonly Key[] = [];

export class BotInput {
    private held = new Set<Key>();
    private pointerHeld = false;
    private pointerX = 0;
    private pointerY = 0;

    public constructor(private readonly input: Input) {
        if (MOVE_KEYS_BY_OCTANT.length !== OCTANTS) throw new Error(`the bot maps ${OCTANTS} move directions to keys but lists ${MOVE_KEYS_BY_OCTANT.length}`);
    }

    public apply(decision: BotDecision, view: WorldViewRect): void {
        this.hold(decision.moveOctant === STAY ? NO_KEYS : MOVE_KEYS_BY_OCTANT[decision.moveOctant]);
        const pointerX = decision.aimX - view.xMin, pointerY = (decision.aimY - view.yMin) / SCREEN_UNIT_HEIGHT_PER_WIDTH;
        this.pointerX = pointerX;
        this.pointerY = pointerY;
        this.input.enqueue({type: "pointerMove", x: pointerX, y: pointerY, ...NO_MODIFIERS});
        if (decision.fire && !this.pointerHeld) this.input.enqueue({type: "pointerDown", button: PointerButton.Left, x: pointerX, y: pointerY, ...NO_MODIFIERS});
        if (!decision.fire && this.pointerHeld) this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x: pointerX, y: pointerY, ...NO_MODIFIERS});
        this.pointerHeld = decision.fire;
        if (decision.bomb) this.tap(Key.Space);
    }

    public release(): void {
        this.hold(NO_KEYS);
        if (this.pointerHeld) this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x: this.pointerX, y: this.pointerY, ...NO_MODIFIERS});
        this.pointerHeld = false;
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    private hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }
}
