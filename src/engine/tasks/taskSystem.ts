import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {InputSystem} from "../input/inputSystem";
import {runningTasksOf} from "./runningTasks";

export class TaskSystem extends System {
    override updateBefore(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    protected onCreate(): void {
        runningTasksOf(this.world);
    }

    public onUpdate(): void {
        runningTasksOf(this.world).update();
    }
}
