import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {GcSystem} from "../core/gcSystem";
import {Input} from "./input";
import {InputMap} from "./inputMap";

export class InputSystem extends System {
    override updateBefore(): readonly SystemCtor<System>[] {
        return [GcSystem];
    }

    public onUpdate(): void {
        const input = this.world.resources.getOrCreate(Input);
        input.useInputMap(this.world.resources.tryGet(InputMap));
        input.beginFrame();
    }
}
