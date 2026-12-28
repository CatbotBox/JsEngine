import {Component} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {fitBetweenCoveredEdges, UI_LOOKS, UiLayout, uiLookOf, UiSize} from "@jsengine/engine/ui";
import {TANKS_CATEGORY} from "../../components";

const CONTENT_HEIGHT = 0;
const NO_PADDING = 0;
const NO_GAP = 0;
const NO_FRAME = 0;

export class TanksOfferedLayout extends Component {
    public static readonly category = TANKS_CATEGORY;

    public gap = 0;
    public height = CONTENT_HEIGHT;
    public windowGap = 0;
    public windowPaddingY = 0;
    public windowHeight = CONTENT_HEIGHT;
    public windowFrameRows = NO_FRAME;
}

export function arrangeOffered(world: World, entity: Entity): void {
    const entities = world.entityManager, offered = entities.getComponent<TanksOfferedLayout>(entity, TanksOfferedLayout), layout = entities.getComponent<UiLayout>(entity, UiLayout);
    if (offered === undefined || layout === undefined) return;
    const inWindow = uiLookOf(world) === UI_LOOKS.window, height = inWindow ? offered.windowHeight : offered.height;
    layout.gap = inWindow ? offered.windowGap : offered.gap;
    layout.paddingTop = layout.paddingBottom = inWindow ? offered.windowPaddingY : NO_PADDING;
    if (height !== CONTENT_HEIGHT) entities.addComponent(entity, Object.assign(new UiSize(), {heightMode: "fixed", height}));
}

export function closeGapsForCoveredEdges(world: World, entity: Entity): void {
    const offered = world.entityManager.getComponent<TanksOfferedLayout>(entity, TanksOfferedLayout);
    if (offered === undefined || offered.windowFrameRows === NO_FRAME || uiLookOf(world) !== UI_LOOKS.window) return;
    const {windowGap: gap, windowPaddingY: paddingY, windowFrameRows: frameRows} = offered;
    fitBetweenCoveredEdges(world, entity, {roomy: {gap, paddingY}, tightest: {gap: NO_GAP, paddingY}, frameRows});
}
