import {EntityCommandBufferSystem, NULL_ENTITY, System, Unchanged} from "../core";
import type {EntityCommandBuffer} from "../core";
import {ComponentLookup} from "../core/entityArchetype";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {Children} from "../translation/children";
import {UI_TABS_PAGE_PRIORITY} from "./uiSystemPriorities";
import {UiTabs} from "./uiTabs";
import {UiTabsState} from "./uiTabsState";

const NOT_A_CHILD = -1;
const STRIP_INDEX = 0;
const READ_ONLY = true;
const TABS_COMPONENTS = {read: {tabs: UiTabs, state: UiTabsState}, write: {children: Children}};

export class UiTabsPageSystem extends System {
    private readonly _tabs = this.createEntityQuery([UiTabs, UiTabsState, Children]);
    private readonly _strips = new ComponentLookup(this, Children);
    private _buffer: EntityCommandBuffer | undefined;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_TABS_PAGE_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._tabs);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
    }

    onUpdate() {
        this._buffer = undefined;
        this._tabs.stream(TABS_COMPONENTS).consume(({tabs, state, children}) => {
            const stripIndex = children.indexOf(state.strip);
            const moved = stripIndex !== NOT_A_CHILD && stripIndex !== STRIP_INDEX;
            if (moved) children.moveChild(state.strip, STRIP_INDEX);
            this.orderTitles(state);
            this.showActivePage(tabs.active, state, children);
            return moved ? undefined : Unchanged;
        });
    }

    private orderTitles(state: Readonly<UiTabsState>): void {
        const entityManager = this.entityManager;
        if (state.strip === NULL_ENTITY || !entityManager.exists(state.strip)) return;
        const titles = state.titles;
        const shown = this._strips.tryGetComponent(state.strip, READ_ONLY);
        if (shown === undefined || titles.every((title, index) => shown.indexOf(title) === index || shown.indexOf(title) === NOT_A_CHILD)) return;
        const strip = entityManager.getComponent<Children>(state.strip, Children)!;
        for (let index = 0; index < titles.length; index++) {
            const current = strip.indexOf(titles[index]);
            if (current !== NOT_A_CHILD && current !== index) strip.moveChild(titles[index], index);
        }
    }

    private showActivePage(active: number, state: Readonly<UiTabsState>, children: Readonly<Children>): void {
        const entityManager = this.entityManager;
        const pages = children.children;
        let page = 0;
        for (let i = 0; i < pages.length; i++) {
            const child = pages[i];
            if (child === state.strip || !entityManager.exists(child)) continue;
            const shown = page++ === active;
            if (entityManager.isEnabled(child) !== shown) this.buffer().setEnabledState(child, shown);
        }
    }

    private buffer(): EntityCommandBuffer {
        return this._buffer ??= this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    }
}
