import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import {Input} from "./input";
import {InputMap} from "./inputMap";

export class InputSystem extends System {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    public onUpdate(): void {
        const input = this.world.resources.getOrCreate(Input);
        input.useInputMap(this.world.resources.tryGet(InputMap));
        input.beginFrame();
    }
}
