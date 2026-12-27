import {Component} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UI_LOOKS, UiLayout, uiLookOf, UiSize} from "@jsengine/engine/ui";
import {TANKS_CATEGORY} from "../../components";

const CONTENT_HEIGHT = 0;
const NO_PADDING = 0;

export class TanksOfferedLayout extends Component {
    public static readonly category = TANKS_CATEGORY;

    public gap = 0;
    public height = CONTENT_HEIGHT;
    public windowGap = 0;
    public windowPaddingY = 0;
    public windowHeight = CONTENT_HEIGHT;
}

export function arrangeOffered(world: World, entity: Entity): void {
    const entities = world.entityManager, offered = entities.getComponent<TanksOfferedLayout>(entity, TanksOfferedLayout), layout = entities.getComponent<UiLayout>(entity, UiLayout);
    if (offered === undefined || layout === undefined) return;
    const inWindow = uiLookOf(world) === UI_LOOKS.window, height = inWindow ? offered.windowHeight : offered.height;
    layout.gap = inWindow ? offered.windowGap : offered.gap;
    layout.paddingTop = layout.paddingBottom = inWindow ? offered.windowPaddingY : NO_PADDING;
    if (height !== CONTENT_HEIGHT) entities.addComponent(entity, Object.assign(new UiSize(), {heightMode: "fixed", height}));
}
