import {RerunSystem} from "../core/rerunSystem";
import type {System, SystemCtor} from "../core/system";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {BodiesMoved} from "./bodiesMoved";
import {TRANSLATION_AFTER_PHYSICS_PRIORITY} from "./physicsPriorities";

export class TranslationAfterPhysicsSystem extends RerunSystem {
    override priority(): number {
        return TRANSLATION_AFTER_PHYSICS_PRIORITY;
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
