import {BeforeTranslationSystemGroup, INCLUDING_DISABLED, System} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, Input} from "@jsengine/engine/input";
import {particlesOf} from "@jsengine/engine/particles";
import {LocalToWorld} from "@jsengine/engine/translation";
import {Vec} from "@jsengine/engine/math";
import {Player} from "./components";
import {Demo2dConfig} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {RandomizeTintSystem} from "./tint";
import type {SystemCtor} from "@jsengine/engine/core";

const ORIGIN = Vec.alloc3();

export class Demo2dPixelBurstSystem extends System {
    private _playerTransforms = this.createEntityQuery([Player, LocalToWorld]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [RandomizeTintSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo2dConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        for (const event of input.events) {
            if (event.type === "keyDown" && input.isActionEvent(event, this._actions.spawnPixels)) this.burstPixels();
        }
        if (actionStepWithoutKeyDown(this.world, this._actions.spawnPixels)) this.burstPixels();
    }

    private burstPixels(): void {
        const at = this._playerTransforms.tryGetSingleton({transform: LocalToWorld}, INCLUDING_DISABLED)?.transform.position ?? ORIGIN;
        particlesOf(this.world).burst(this.world.resources.get(Demo2dConfig).pixelBurst, Vec.x(at), Vec.y(at));
    }
}
