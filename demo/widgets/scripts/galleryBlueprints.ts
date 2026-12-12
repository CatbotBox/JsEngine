import {Input} from "@jsengine/engine/input";
import {UiDock} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {GalleryDock} from "./components";
import {BLUEPRINTS_PANEL, toggledGalleryPanel} from "./galleryDockLayout";
import {GallerySystem} from "./gallerySystem";

const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};

export class GalleryBlueprintsToggleSystem extends GallerySystem {
    private readonly _docks = this.createEntityQuery([GalleryDock, UiDock]);
    private _actions!: ProjectInputActions;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._docks);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (!this.world.resources.getOrCreate(Input).actionPressed(this._actions.blueprints)) return;
        this._docks.stream(DOCK_COMPONENTS).consume(({dock}) => {
            dock.layout = toggledGalleryPanel(dock.layout, BLUEPRINTS_PANEL);
        });
    }
}
