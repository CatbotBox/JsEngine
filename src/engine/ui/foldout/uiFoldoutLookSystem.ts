import {EntityCommandBuffer, NULL_ENTITY, System, Unchanged} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {Children} from "../../translation/children";
import {UiBox} from "../node/uiBox";
import {UiFoldout} from "./uiFoldout";
import {UiFoldoutArranger} from "./uiFoldoutArranger";
import {UI_FOLDOUT_PART_ROLES, UiFoldoutPart} from "./uiFoldoutPart";
import {foldoutHeaderComponents, foldoutPartName, foldoutTitleComponents, styleFoldoutHeader, styleFoldoutTitle} from "./uiFoldoutParts";
import {UiFoldoutState} from "./uiFoldoutState";
import {foldoutThemeOf, UiFoldoutThemeWatch} from "./uiFoldoutTheme";
import type {UiFoldoutTheme} from "./uiFoldoutTheme";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiText} from "../node/uiText";

const INCLUDE_DISABLED = true;
const COLUMN_DIRECTION = "column";
const FOLDOUT_COMPONENTS = {read: {foldout: UiFoldout}, optional: {children: Children}, write: {state: UiFoldoutState}};
const PART_COMPONENTS = {read: {part: UiFoldoutPart}};
const EVERY_PART = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class UiFoldoutLookSystem extends System {
    private readonly _foldouts = this.createEntityQuery([UiFoldout, UiFoldoutState]);
    private readonly _parts = this.createEntityQuery([UiFoldoutPart]);
    private readonly _changedFoldouts = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _everyFoldout = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
    private readonly _themeWatch = new UiFoldoutThemeWatch();
    private readonly _buffer = new EntityCommandBuffer();
    private readonly _arranged: Entity[] = [];
    private _arranger!: UiFoldoutArranger;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._foldouts);
        this._arranger = new UiFoldoutArranger(this.world, this._buffer);
    }

    onUpdate() {
        const theme = foldoutThemeOf(this.world);
        const themeChanged = this._themeWatch.differs(theme);
        if (themeChanged) this._themeWatch.record(theme);
        this._changedFoldouts.filterLastUpdated = this.lastUpdateStamp;
        const arranged = this._arranged;
        arranged.length = 0;
        this._foldouts.stream(FOLDOUT_COMPONENTS, themeChanged ? this._everyFoldout : this._changedFoldouts).consume(({entity, foldout, state}) => {
            arranged.push(entity);
            if (this.hasParts(state)) return Unchanged;
            this.buildParts(entity, foldout, state, theme);
            return undefined;
        });
        if (!this._buffer.isEmpty) this._buffer.playback(this.entityManager);
        for (let i = 0; i < arranged.length; i++) this.arrange(arranged[i], theme);
        if (!this._buffer.isEmpty) this._buffer.playback(this.entityManager);
        this._arranger.applyVisibility();
    }

    private hasParts(state: Readonly<UiFoldoutState>): boolean {
        const entityManager = this.entityManager;
        return state.header !== NULL_ENTITY && state.title !== NULL_ENTITY && entityManager.exists(state.header) && entityManager.exists(state.title);
    }

    private buildParts(entity: Entity, foldout: Readonly<UiFoldout>, state: UiFoldoutState, theme: Readonly<UiFoldoutTheme>): void {
        const buffer = this._buffer, entityManager = this.entityManager;
        this._parts.stream(PART_COMPONENTS, EVERY_PART).consume(({entity: part, part: owner}) => {
            if (owner.foldout === entity) buffer.destroyEntity(part);
        });
        const header = buffer.createEntity(foldoutPartName(entityManager, entity, UI_FOLDOUT_PART_ROLES.header), foldoutHeaderComponents(theme, entity));
        state.header = header;
        state.title = buffer.createEntity(foldoutPartName(entityManager, entity, UI_FOLDOUT_PART_ROLES.title), foldoutTitleComponents(theme, entity, header, foldout.open, foldout.label));
    }

    private arrange(entity: Entity, theme: Readonly<UiFoldoutTheme>): void {
        const entityManager = this.entityManager;
        const foldout = entityManager.getComponent<UiFoldout>(entity, UiFoldout)!;
        const state = entityManager.getComponent<UiFoldoutState>(entity, UiFoldoutState)!;
        if (!this.hasParts(state)) return;
        const layout = entityManager.getComponent<UiLayout>(entity, UiLayout);
        if (layout !== undefined && layout.direction !== COLUMN_DIRECTION) layout.direction = COLUMN_DIRECTION;
        styleFoldoutHeader(theme, entityManager.getComponent<UiLayout>(state.header, UiLayout)!, entityManager.getComponent<UiBox>(state.header, UiBox)!);
        styleFoldoutTitle(theme, foldout.open, foldout.label, entityManager.getComponent<UiText>(state.title, UiText)!);
        this._arranger.arrange(foldout, state, entityManager.getComponent<Children>(entity, Children));
    }
}
