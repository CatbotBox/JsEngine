import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {GcSystem} from "../core/gcSystem";
import {Input} from "./input";
import {InputMap} from "./inputMap";

const INPUT_LINGER_MS = 1000;
const NO_LINGER_MS = 0;

export class InputSystem extends System {
    private _lingerLeftMs = NO_LINGER_MS;

    override updateBefore(): readonly SystemCtor<System>[] {
        return [GcSystem];
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(Input).onEnqueued(() => this.world.wake());
    }

    public onUpdate(): void {
        const input = this.world.resources.getOrCreate(Input);
        input.useInputMap(this.world.resources.tryGet(InputMap));
        input.beginFrame();
        this.lingerAfter(input);
    }

    private lingerAfter(input: Input): void {
        this._lingerLeftMs = input.events.length > 0 ? INPUT_LINGER_MS : Math.max(NO_LINGER_MS, this._lingerLeftMs - this.world.time.deltaTimeMs);
        if (this._lingerLeftMs > NO_LINGER_MS || input.holdsKeyOrButton) this.world.wake();
    }
}
