import {Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {UI_SIZE_MODES, UiBox, UiLayout, UiModal, UiSize, UiTextField} from "@jsengine/engine/ui";
import {UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import {editorAppLookKindOf, editorAppLookOf} from "./editorAppLook";
import type {EditorAppLookKind} from "./editorAppLook";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EditorAppSystem} from "./editorAppSystem";
import {WINDOW_SHAPES} from "./editorCssShapes";
import {EditorAppInspectorHeaderSystem} from "./inspectorHeader";
import {EditorAppLookOnly, EditorAppLookRole} from "./lookComponents";
import {windowBarUnderline, windowDialogOutline} from "./windowBoxPaints";

const INCLUDE_DISABLED = true;
const ADDED = {includeDisabled: INCLUDE_DISABLED, includeEntity: true as const, structuralFilter: "additions" as const};
const BAR_ROLE = "bar";
const FIELD_ROLE = "field";
const SQUARE = 0;
const NO_PADDING = 0;
const WINDOW_LOOK: EditorAppLookKind = "window";

type AddedSince = typeof ADDED & {filterLastUpdated: number};

interface UnpaddedField {
    readonly entity: Entity;
    readonly paddingY: number;
}

export class EditorAppLookDetailsSystem extends EditorAppSystem {
    private readonly _lookOnly = this.createEntityQuery([EditorAppLookOnly]);
    private readonly _roles = this.createEntityQuery([EditorAppLookRole, UiBox]);
    private readonly _modals = this.createEntityQuery([UiModal, Children]);
    private readonly _textFields = this.createEntityQuery([UiTextField]);
    private readonly _textFieldBoxes = this.createEntityQuery([UiTextField, UiBox]);
    private readonly _shown: Entity[] = [];
    private readonly _hidden: Entity[] = [];
    private readonly _unpadded: UnpaddedField[] = [];
    private readonly _underlined: Entity[] = [];
    private readonly _dialogs: Entity[] = [];

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), EditorAppLookSystem, EditorAppInspectorHeaderSystem];
    }

    onUpdate(): void {
        const kind = editorAppLookKindOf(this.world), added = {...ADDED, filterLastUpdated: this.lastUpdateStamp};
        this.showLookOnly(kind, added);
        if (kind !== WINDOW_LOOK) return;
        this._roles.stream({read: {role: EditorAppLookRole}, write: {box: UiBox}}, added).forEach(({entity, role, box}) => {
            if (role.role === BAR_ROLE) this._underlined.push(entity);
            return role.role === FIELD_ROLE ? roundedField(box) : Unchanged;
        });
        this._modals.stream({read: {children: Children}}, added).forEach(({children}) => this._dialogs.push(...children.children));
        this.shapeTextFields(added);
        this.attach(this._underlined, windowBarUnderline);
        this.attach(this._dialogs, windowDialogOutline);
    }

    private showLookOnly(kind: EditorAppLookKind, added: AddedSince): void {
        const entityManager = this.entityManager;
        this._lookOnly.stream({read: {only: EditorAppLookOnly}}, added).forEach(({entity, only}) => {
            (only.look === kind ? this._shown : this._hidden).push(entity);
        });
        for (const entity of this._shown.splice(0)) if (!entityManager.isEnabled(entity)) entityManager.setEnabledState(entity, true);
        for (const entity of this._hidden.splice(0)) if (entityManager.isEnabled(entity)) entityManager.setEnabledState(entity, false);
    }

    private shapeTextFields(added: AddedSince): void {
        const look = editorAppLookOf(this.world), paddingX = look.fieldPaddingX, entityManager = this.entityManager;
        this._textFields.stream({read: {field: UiTextField}, optional: {layout: UiLayout, size: UiSize}}, added).forEach(({entity, layout, size}) => {
            if (layout === undefined) this._unpadded.push({entity, paddingY: size?.heightMode === UI_SIZE_MODES.fixed ? NO_PADDING : look.fieldPaddingY});
        });
        this._textFieldBoxes.stream({read: {field: UiTextField}, write: {box: UiBox}}, added).forEach(({box}) => box.cornerRadius === SQUARE ? roundedField(box) : Unchanged);
        for (const {entity, paddingY} of this._unpadded.splice(0)) {
            entityManager.addComponent(entity, Object.assign(new UiLayout(), {direction: "row", paddingLeft: paddingX, paddingRight: paddingX, paddingTop: paddingY, paddingBottom: paddingY}));
        }
    }

    private attach(entities: Entity[], paint: () => UiBoxPaint): void {
        const entityManager = this.entityManager;
        for (const entity of entities.splice(0)) {
            if (entityManager.exists(entity) && entityManager.hasComponent(entity, UiBox) && !entityManager.hasComponent(entity, UiBoxPaint)) entityManager.addComponent(entity, paint());
        }
    }
}

function roundedField(box: UiBox): typeof Unchanged | undefined {
    if (box.cornerRadius === WINDOW_SHAPES.fieldRadius) return Unchanged;
    box.cornerRadius = WINDOW_SHAPES.fieldRadius;
    return undefined;
}
