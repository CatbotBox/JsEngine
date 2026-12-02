import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents, UiFocus, UiPickerState} from "@jsengine/engine/ui";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppCommandPalette} from "./menuComponents";

const PALETTE_COMPONENTS = {read: {state: UiPickerState}};
const WITH_ENTITY = {includeEntity: true as const};

export class EditorAppCommandPaletteSystem extends System {
    private readonly _palettes = this.createEntityQuery([EditorAppCommandPalette, UiPickerState]);
    private _open = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._palettes);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const events = this.world.resources.tryGet(UiEvents);
        const focus = this.world.resources.getOrCreate(UiFocus);
        this._palettes.stream(PALETTE_COMPONENTS, WITH_ENTITY).consume(({entity, state}) => {
            const open = state.popup !== NULL_ENTITY;
            if (!open && this._open) this.returnFocus(focus, entity, project);
            this._open = open;
            for (const submit of events?.of("submit") ?? []) {
                if (submit.target === entity) project.palette.run(submit.index);
            }
        });
    }

    private returnFocus(focus: UiFocus, palette: Entity, project: EditorAppProject): void {
        const target = project.ui.paletteReturnFocus;
        project.ui.paletteReturnFocus = NULL_ENTITY;
        const lost = focus.focused === NULL_ENTITY || focus.focused === palette || !this.entityManager.exists(focus.focused);
        if (lost && target !== NULL_ENTITY && this.entityManager.exists(target)) focus.focus(target, focus.focusVisible);
    }
}
