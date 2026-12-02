import {SystemGroup} from "../../core";
import {UiEvents} from "./uiEvents";
import {UiTreeIndex} from "../node/uiTreeIndex";
import {BeforeTranslationSystemGroup} from "../../core/beforeTranslationSystemGroup";
import {InputSystem} from "../../input/inputSystem";
import {GcSystem} from "../../core/gcSystem";
import type {System, SystemCtor} from "../../core/system";

export class UiInputSystemGroup extends SystemGroup {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, GcSystem];
    }

    protected onCreate() {
        this.world.resources.getOrCreate(UiEvents);
    }

    override onUpdate(): void {
        this.world.resources.getOrCreate(UiEvents).beginFrame(this.world.resources.tryGet(UiTreeIndex));
        super.onUpdate();
    }

    override onDisable(): void {
        super.onDisable();
        this.world.resources.tryGet(UiEvents)?.clear();
    }
}
