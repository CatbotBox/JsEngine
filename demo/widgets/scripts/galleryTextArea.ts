import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {textLines, UiDock, UiEvents, UiText, UiTextField} from "@jsengine/engine/ui";
import {UiTextArea} from "@jsengine/engine/ui/textArea";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {GalleryDock, GalleryTextArea} from "./components";
import {TEXT_AREA_PANEL, toggledGalleryPanel} from "./galleryDockLayout";
import {GallerySystem} from "./gallerySystem";

const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};
const NOT_SUBMITTED = 0;
const ONE = 1;
const PLURAL_SUFFIX = "s";
const SINGULAR_SUFFIX = "";

function counted(count: number, noun: string): string {
    return `${count} ${noun}${count === ONE ? SINGULAR_SUFFIX : PLURAL_SUFFIX}`;
}

export function galleryTextAreaStatus(text: string, submits: number): string {
    return `${counted(textLines(text).length, "line")}, ${counted([...text].length, "character")}, committed ${counted(submits, "time")}`;
}

export class GalleryTextAreaSystem extends GallerySystem {
    private readonly _panels = this.createEntityQuery([GalleryTextArea, UiTextArea]);
    private readonly _docks = this.createEntityQuery([GalleryDock, UiDock]);
    private _actions!: ProjectInputActions;
    private _submits = NOT_SUBMITTED;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._panels);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.textArea)) {
            this._docks.stream(DOCK_COMPONENTS).consume(({dock}) => {
                dock.layout = toggledGalleryPanel(dock.layout, TEXT_AREA_PANEL);
            });
        }
        const events = this.world.resources.getOrCreate(UiEvents);
        for (const submit of events.of("submit")) if (this.isGalleryArea(submit.target)) this._submits++;
        this._panels.stream({read: {gallery: GalleryTextArea, field: UiTextField}}).consume(({gallery, field}) => this.report(gallery.status, field.text));
    }

    private isGalleryArea(entity: Entity): boolean {
        return this.entityManager.exists(entity) && this.entityManager.hasComponent(entity, GalleryTextArea);
    }

    private report(status: Entity, text: string): void {
        const line = this.entityManager.getComponent<UiText>(status, UiText);
        const shown = galleryTextAreaStatus(text, this._submits);
        if (line !== undefined && line.text !== shown) line.text = shown;
    }
}
