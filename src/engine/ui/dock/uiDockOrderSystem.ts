import {NULL_ENTITY, System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {Children} from "../../translation/children";
import {dockNodes} from "./dockLayout";
import type {DockNode} from "./dockLayout";
import {UiDockState} from "./uiDockState";
import {UiTabsState} from "./uiTabsState";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiTabsPageSystem} from "./uiTabsPageSystem";
import type {SystemCtor} from "../../core/system";

const NOT_A_CHILD = -1;
const FIRST_CHILD = 0;
const STATE_COMPONENTS = {read: {state: UiDockState}};
const EVERY_DOCK = {includeEntity: true as const};

function placed(children: Children, entity: Entity, index: number): number {
    const current = children.indexOf(entity);
    if (current === NOT_A_CHILD) return index;
    if (current !== index) children.moveChild(entity, index);
    return index + 1;
}

export class UiDockOrderSystem extends System {
    private readonly _docks = this.createEntityQuery([UiDockState]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiTabsPageSystem, UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._docks);
    }

    onUpdate() {
        this._docks.stream(STATE_COMPONENTS, EVERY_DOCK).consume(({entity, state}) => {
            const root = state.built?.root;
            if (root === undefined) return Unchanged;
            this.orderDock(entity, state, root);
            for (const node of dockNodes(root)) this.orderNode(state, node);
            return Unchanged;
        });
    }

    private childrenOf(entity: Entity | undefined): Children | undefined {
        if (entity === undefined || entity === NULL_ENTITY || !this.entityManager.exists(entity)) return undefined;
        return this.entityManager.getComponent<Children>(entity, Children);
    }

    private orderDock(dock: Entity, state: Readonly<UiDockState>, root: DockNode): void {
        const children = this.childrenOf(dock);
        if (children === undefined) return;
        const rootEntity = state.nodes.get(root.id);
        if (rootEntity !== undefined) placed(children, rootEntity, FIRST_CHILD);
        const last = children.children.length - 1;
        if (children.indexOf(state.preview) !== NOT_A_CHILD) placed(children, state.preview, last);
    }

    private orderNode(state: Readonly<UiDockState>, node: DockNode): void {
        const entity = state.nodes.get(node.id);
        const children = this.childrenOf(entity);
        if (children === undefined) return;
        let index = FIRST_CHILD;
        if (node.kind === "split") {
            for (const child of node.children) {
                const childEntity = state.nodes.get(child.id);
                if (childEntity !== undefined) index = placed(children, childEntity, index);
            }
            return;
        }
        const strip = this.entityManager.getComponent<UiTabsState>(entity!, UiTabsState)?.strip ?? NULL_ENTITY;
        if (strip !== NULL_ENTITY) index = placed(children, strip, index);
        for (const panel of node.panels) {
            const page = state.pages.get(panel);
            if (page !== undefined) index = placed(children, page, index);
        }
    }
}
