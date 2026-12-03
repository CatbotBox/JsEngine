import {commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiBox, UiLayout, UiModal, UiTextField} from "@jsengine/engine/ui";
import {UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import {editorAppLookKindOf} from "./editorAppLook";
import type {EditorAppLookKind} from "./editorAppLook";
import {WINDOW_SHAPES} from "./editorCssShapes";
import {EditorAppLookOnly, EditorAppLookRole} from "./lookComponents";
import {windowBarUnderline, windowDialogOutline} from "./windowBoxPaints";

const INCLUDE_DISABLED = true;
const SHOWN = true;
const HIDDEN = false;
const ADDED = {includeDisabled: INCLUDE_DISABLED, includeEntity: true as const, structuralFilter: "additions" as const};
const BAR_ROLE = "bar";
const FIELD_ROLE = "field";
const WINDOW_LOOK: EditorAppLookKind = "window";

export class EditorAppLookDetailsSystem extends System {
    private readonly _lookOnly = this.createEntityQuery([EditorAppLookOnly]);
    private readonly _roles = this.createEntityQuery([EditorAppLookRole, UiBox]);
    private readonly _modals = this.createEntityQuery([UiModal, Children]);
    private readonly _textFields = this.createEntityQuery([UiTextField]);
    private readonly _unpadded: Entity[] = [];
    private readonly _underlined: Entity[] = [];
    private readonly _dialogs: Entity[] = [];

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const kind = editorAppLookKindOf(this.world), added = {...ADDED, filterLastUpdated: this.lastUpdateStamp};
        const buffer = commandBufferOf(this.world);
        this._lookOnly.stream({read: {only: EditorAppLookOnly}}, added).forEach(({entity, only}) => {
            const shown = only.look === kind ? SHOWN : HIDDEN;
            if (this.entityManager.isEnabled(entity) !== shown) buffer.setEnabledState(entity, shown);
        });
        if (kind !== WINDOW_LOOK) return;
        this._roles.stream({read: {role: EditorAppLookRole}, write: {box: UiBox}}, added).forEach(({entity, role, box}) => {
            if (role.role === BAR_ROLE) this._underlined.push(entity);
            if (role.role !== FIELD_ROLE || box.cornerRadius === WINDOW_SHAPES.fieldRadius) return Unchanged;
            box.cornerRadius = WINDOW_SHAPES.fieldRadius;
            return undefined;
        });
        this._modals.stream({read: {children: Children}}, added).forEach(({children}) => this._dialogs.push(...children.children));
        this.padTextFields(added);
        this.attach(this._underlined, windowBarUnderline);
        this.attach(this._dialogs, windowDialogOutline);
    }

    private padTextFields(added: typeof ADDED & {filterLastUpdated: number}): void {
        const padding = WINDOW_SHAPES.fieldPaddingX;
        this._textFields.stream({read: {field: UiTextField}, optional: {layout: UiLayout}}, added).forEach(({entity, layout}) => {
            if (layout === undefined) this._unpadded.push(entity);
        });
        const buffer = commandBufferOf(this.world);
        for (const entity of this._unpadded) buffer.addComponent(entity, Object.assign(new UiLayout(), {direction: "row", paddingLeft: padding, paddingRight: padding}));
        this._unpadded.length = 0;
    }

    private attach(entities: Entity[], paint: () => UiBoxPaint): void {
        const entityManager = this.entityManager, buffer = commandBufferOf(this.world);
        for (const entity of entities) {
            if (entityManager.exists(entity) && entityManager.hasComponent(entity, UiBox) && !entityManager.hasComponent(entity, UiBoxPaint)) buffer.addComponent(entity, paint());
        }
        entities.length = 0;
    }
}
