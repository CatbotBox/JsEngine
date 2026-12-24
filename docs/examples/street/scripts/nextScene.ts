import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {loadWorldScene, worldSceneLoading} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

export class NextScene extends Component {
    public path = "";
}

export class NextSceneSystem extends System {
    private readonly _nextScenes = this.createEntityQuery([NextScene]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (!this.world.resources.get(Input).actionPressed(this._actions.nextScene)) return;
        const next = this._nextScenes.tryGetSingleton({scene: NextScene});
        if (next !== undefined && !worldSceneLoading(this.world)) loadWorldScene(this.world, next.scene.path);
    }
}
