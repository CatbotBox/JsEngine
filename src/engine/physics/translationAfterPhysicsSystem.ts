import {RerunSystem} from "../core/rerunSystem";
import type {System, SystemCtor} from "../core/system";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {BodiesMoved} from "./bodiesMoved";

export class TranslationAfterPhysicsSystem extends RerunSystem {
    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    public rerunOf(): SystemCtor<System> {
        return TranslationSystemGroup;
    }

    protected override onCreate(): void {
        super.onCreate();
        this.requireResourceForUpdate(BodiesMoved);
    }

    override onUpdate(): void {
        super.onUpdate();
        this.world.resources.remove(BodiesMoved);
    }
}
