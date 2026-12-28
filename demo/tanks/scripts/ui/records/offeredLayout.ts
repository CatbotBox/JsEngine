import {Component} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {coveredScreenEdgesOf} from "@jsengine/engine/rendering";
import {UI_LOOKS, UiLayout, uiLookOf, UiSize} from "@jsengine/engine/ui";
import {TANKS_CATEGORY} from "../../components";

const CONTENT_HEIGHT = 0;
const NO_PADDING = 0;
const NO_GAP = 0;
const NO_ROWS = 0;
const GAPS_BETWEEN_PARTS = 4;

export class TanksOfferedLayout extends Component {
    public static readonly category = TANKS_CATEGORY;

    public gap = 0;
    public height = CONTENT_HEIGHT;
    public windowGap = 0;
    public windowPaddingY = 0;
    public windowHeight = CONTENT_HEIGHT;
    public framedWindowRows = CONTENT_HEIGHT;
}

export function arrangeOffered(world: World, entity: Entity): void {
    const entities = world.entityManager, offered = entities.getComponent<TanksOfferedLayout>(entity, TanksOfferedLayout), layout = entities.getComponent<UiLayout>(entity, UiLayout);
    if (offered === undefined || layout === undefined) return;
    const inWindow = uiLookOf(world) === UI_LOOKS.window, height = inWindow ? offered.windowHeight : offered.height;
    layout.gap = inWindow ? offered.windowGap : offered.gap;
    layout.paddingTop = layout.paddingBottom = inWindow ? offered.windowPaddingY : NO_PADDING;
    if (height !== CONTENT_HEIGHT) entities.addComponent(entity, Object.assign(new UiSize(), {heightMode: "fixed", height}));
}

export function closeGapsForCoveredEdges(world: World, entity: Entity, screenRows: number): void {
    const entities = world.entityManager, offered = entities.getComponent<TanksOfferedLayout>(entity, TanksOfferedLayout), layout = entities.getComponent<UiLayout>(entity, UiLayout);
    if (offered === undefined || layout === undefined || offered.framedWindowRows === CONTENT_HEIGHT || uiLookOf(world) !== UI_LOOKS.window) return;
    const gap = Math.max(NO_GAP, offered.windowGap - rowsLostToCoveredEdges(world, offered.framedWindowRows, screenRows) / GAPS_BETWEEN_PARTS);
    if (layout.gap !== gap) layout.gap = gap;
}

function rowsLostToCoveredEdges(world: World, neededRows: number, screenRows: number): number {
    const {top, bottom} = coveredScreenEdgesOf(world), coveredRows = screenRows * (top + bottom);
    return Math.max(NO_ROWS, Math.min(coveredRows, neededRows - screenRows + coveredRows));
}
