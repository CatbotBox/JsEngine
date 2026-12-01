import {SystemGroup} from "../core";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {UiEvents} from "./uiEvents";
import {UiTreeIndex} from "./uiTreeIndex";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {InputSystem} from "../input/inputSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import type {System, SystemCtor} from "../core/system";

export class UiInputSystemGroup extends SystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, SimulationSystemGroup];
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
