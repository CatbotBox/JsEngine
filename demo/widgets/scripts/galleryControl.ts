import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {KEYBOARD_FOCUS, NOT_IN_TREE, UiFocus, UiTreeIndex} from "@jsengine/engine/ui";
import {GalleryList} from "./components";
import {GallerySystem} from "./gallerySystem";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const GALLERY_LISTS = {read: {gallery: GalleryList}};
const WITH_ENTITY = {includeEntity: true as const};

export class GalleryControlSystem extends GallerySystem {
    private readonly _lists = this.createEntityQuery([GalleryList]);
    private _actions!: ProjectInputActions;
    private _listFocused = false;

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (!this._listFocused) this.focusFirstList();
    }

    private focusFirstList(): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        if (tree === undefined) return;
        let first: Entity = NULL_ENTITY;
        this._lists.stream(GALLERY_LISTS, WITH_ENTITY).consume(({entity}) => {
            if (first === NULL_ENTITY && tree.indexOf(entity) !== NOT_IN_TREE) first = entity;
        });
        if (first === NULL_ENTITY) return;
        this.world.resources.getOrCreate(UiFocus).focus(first, KEYBOARD_FOCUS);
        this._listFocused = true;
    }
}
