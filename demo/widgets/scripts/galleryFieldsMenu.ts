import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {menuItem, openUiContextMenu, UiDock, UiEvents, UiRect} from "@jsengine/engine/ui";
import type {UiChooseEvent, UiMenuItem} from "@jsengine/engine/ui";
import {GalleryDock} from "./components";
import {GalleryFieldsMenu, GallerySample} from "./galleryFieldsComponents";
import {FIELDS_PANEL, toggledGalleryPanel} from "./galleryDockLayout";
import {resetSample} from "./gallerySamples";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {GallerySystem} from "./gallerySystem";

export const RESET_SAMPLES_ID = "fields.reset";

const MENU_ITEMS: readonly UiMenuItem[] = [menuItem(RESET_SAMPLES_ID, "Reset Both")];
const MENU_ROWS_BELOW = 1;
const INCLUDE_DISABLED = true;
const SAMPLE_COMPONENTS = {write: {sample: GallerySample}};
const EVERY_SAMPLE = {includeDisabled: INCLUDE_DISABLED};
const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};

export class GalleryFieldsMenuSystem extends GallerySystem {
    private readonly _menus = this.createEntityQuery([GalleryFieldsMenu]);
    private readonly _samples = this.createEntityQuery([GallerySample]);
    private readonly _docks = this.createEntityQuery([GalleryDock, UiDock]);
    private _actions!: ProjectInputActions;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._menus);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.fields)) this.toggleFieldsPanel();
        const events = this.world.resources.getOrCreate(UiEvents);
        for (const click of events.of("click")) if (this.entityManager.hasComponent(click.target, GalleryFieldsMenu)) this.openMenu(click.target);
        for (const choice of events.of("choose")) this.choose(choice);
    }

    private openMenu(button: Entity): void {
        const rect = this.entityManager.getComponent<UiRect>(button, UiRect);
        if (rect !== undefined) openUiContextMenu(this.world, button, MENU_ITEMS, rect.x, rect.y + MENU_ROWS_BELOW);
    }

    private choose(choice: UiChooseEvent): void {
        if (choice.id !== RESET_SAMPLES_ID || !this.entityManager.hasComponent(choice.target, GalleryFieldsMenu)) return;
        this._samples.stream(SAMPLE_COMPONENTS, EVERY_SAMPLE).consume(({sample}) => resetSample(sample));
    }

    private toggleFieldsPanel(): void {
        this._docks.stream(DOCK_COMPONENTS).consume(({dock}) => {
            dock.layout = toggledGalleryPanel(dock.layout, FIELDS_PANEL);
        });
    }
}
