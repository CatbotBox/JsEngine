import {System} from "./system";
import type {SystemCtor} from "./system";

export abstract class RerunSystem extends System {
    public abstract rerunOf(): SystemCtor<System>;

    protected override onCreate(): void {
        this.world.ensureSystemExists(this.rerunOf());
    }

    onUpdate(): void {
        this.world.tryGetSystem(this.rerunOf())?.update();
    }
}
