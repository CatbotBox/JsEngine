import {NULL_ENTITY} from "@jsengine/engine/core";
import {UiEvents, UiPickerState} from "@jsengine/engine/ui";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppCommandPalette} from "./menuComponents";
import {returnLostFocus} from "./uiTrees";

const PALETTE_COMPONENTS = {read: {state: UiPickerState}};
const WITH_ENTITY = {includeEntity: true as const};

export class EditorAppCommandPaletteSystem extends EditorAppSystem {
    private readonly _palettes = this.createEntityQuery([EditorAppCommandPalette, UiPickerState]);
    private _open = false;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._palettes);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const events = this.world.resources.tryGet(UiEvents);
        this._palettes.stream(PALETTE_COMPONENTS, WITH_ENTITY).consume(({entity, state}) => {
            const open = state.popup !== NULL_ENTITY;
            if (!open && this._open) {
                returnLostFocus(this.world, project.ui.paletteReturnFocus, entity);
                project.ui.paletteReturnFocus = NULL_ENTITY;
            }
            this._open = open;
            for (const submit of events?.of("submit") ?? []) {
                if (submit.target === entity) project.palette.run(submit.index);
            }
        });
    }
}
