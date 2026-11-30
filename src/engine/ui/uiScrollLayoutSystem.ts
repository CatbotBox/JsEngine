import {System} from "../core";
import type {Entity, EntityManager} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {FlexScrollCaps} from "./layout/flexScrollCaps";
import type {FlexScrollStyle} from "./layout/flexStyle";
import {UiLayoutHooks} from "./uiLayoutHooks";
import type {UiScrollLayoutHook} from "./uiLayoutHooks";
import {UI_LAYOUT_PRIORITY} from "./uiSystemPriorities";

function requireScrollAxis(entityManager: EntityManager, entity: Entity, scroll: Readonly<FlexScrollStyle>): void {
    if (scroll.horizontalScrollEnabled || scroll.verticalScrollEnabled) return;
    const name = entityManager.nameOf(entity);
    const subject = name === undefined ? `entity ${entity}` : `"${name}" (entity ${entity})`;
    throw new Error(`UiScroll on ${subject} has neither horizontalScrollEnabled nor verticalScrollEnabled`);
}

const SCROLL_LAYOUT_HOOK: UiScrollLayoutHook = {
    createCaps: () => new FlexScrollCaps(),
    requireScrollAxis,
};

export class UiScrollLayoutSystem extends System {
    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_LAYOUT_PRIORITY;
    }

    protected onCreate() {
        this.world.resources.getOrCreate(UiLayoutHooks).scroll = SCROLL_LAYOUT_HOOK;
    }

    protected override onDestroy(): void {
        const hooks = this.world.resources.tryGet(UiLayoutHooks);
        if (hooks?.scroll === SCROLL_LAYOUT_HOOK) hooks.scroll = undefined;
    }

    onUpdate() {
    }
}
