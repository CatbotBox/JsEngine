import {NULL_ENTITY} from "../../core";
import type {Entity, EntityCommandBuffer, World} from "../../core";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import type {UiFoldout} from "./uiFoldout";
import {NO_HIDDEN_BODY} from "./uiFoldoutState";
import type {UiFoldoutState} from "./uiFoldoutState";
import {moveUiNode} from "../node/uiNodeParenting";

const FIRST_CHILD = 0;

export class UiFoldoutArranger {
    private readonly _shown: Entity[] = [];
    private readonly _hidden: Entity[] = [];

    public constructor(private readonly _world: World, private readonly _buffer: EntityCommandBuffer) {
    }

    public arrange(foldout: Readonly<UiFoldout>, state: UiFoldoutState, children: Children | undefined): void {
        this.placeTitleAndTrailing(foldout.trailing, state);
        if (children === undefined) return;
        if (children.indexOf(state.header) > FIRST_CHILD) children.moveChild(state.header, FIRST_CHILD);
        if (foldout.open) this.restore(state);
        else this.hide(state, children, foldout.trailing);
    }

    public applyVisibility(): void {
        const entityManager = this._world.entityManager;
        for (let i = 0; i < this._shown.length; i++) entityManager.setEnabledState(this._shown[i], true);
        for (let i = 0; i < this._hidden.length; i++) entityManager.setEnabledState(this._hidden[i], false);
        this._shown.length = 0;
        this._hidden.length = 0;
    }

    private placeTitleAndTrailing(trailing: Entity, state: Readonly<UiFoldoutState>): void {
        const entityManager = this._world.entityManager;
        const header = entityManager.getComponent<Children>(state.header, Children);
        if (header !== undefined && header.indexOf(state.title) > FIRST_CHILD) header.moveChild(state.title, FIRST_CHILD);
        if (trailing === NULL_ENTITY || trailing === state.header || !entityManager.exists(trailing)) return;
        if (entityManager.getComponent<Parent>(trailing, Parent)?.entity !== state.header) moveUiNode(this._world, this._buffer, trailing, state.header);
    }

    private restore(state: UiFoldoutState): void {
        const hidden = state.hiddenBody;
        if (hidden.length === 0) return;
        for (let i = 0; i < hidden.length; i++) {
            if (this._world.entityManager.exists(hidden[i])) this._shown.push(hidden[i]);
        }
        state.hiddenBody = NO_HIDDEN_BODY;
    }

    private hide(state: UiFoldoutState, children: Readonly<Children>, trailing: Entity): void {
        const entityManager = this._world.entityManager;
        let hidden: Entity[] | undefined;
        const body = children.children;
        for (let i = 0; i < body.length; i++) {
            const child = body[i];
            if (child === state.header || child === trailing || !entityManager.exists(child) || !entityManager.isEnabled(child)) continue;
            (hidden ??= [...state.hiddenBody]).push(child);
            this._hidden.push(child);
        }
        if (hidden !== undefined) state.hiddenBody = hidden;
    }
}
