import {System} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {FlexScrollCaps} from "../layout/flexScrollCaps";
import type {FlexScrollStyle} from "../layout/flexStyle";
import {UiLayoutHooks} from "./uiLayoutHooks";
import type {UiScrollLayoutHook} from "./uiLayoutHooks";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UiLayoutSystem} from "./uiLayoutSystem";
import type {SystemCtor} from "../../core/system";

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

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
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

export const UI_SCROLL_LAYOUT_SYSTEMS: readonly SystemCtor<System>[] = [UiScrollLayoutSystem];
