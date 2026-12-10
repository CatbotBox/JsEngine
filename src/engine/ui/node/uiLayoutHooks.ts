import {Resource} from "../../core";
import type {Entity, EntityManager, World} from "../../core";
import type {FlexCaps} from "../layout/flexLayout";
import type {FlexScrollStyle} from "../layout/flexStyle";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";

export interface UiScrollLayoutHook {
    createCaps(): FlexCaps;
    requireScrollAxis(entityManager: EntityManager, entity: Entity, scroll: Readonly<FlexScrollStyle>): void;
}

export interface UiDisplayScaleHook {
    displayScaleFor(requestedScale: number, screenColumns: number, screenRows: number): number;
}

export class UiLayoutHooks extends Resource {
    public scroll: UiScrollLayoutHook | undefined;
    public text: UiTextMetrics | undefined;
    public displayScale: UiDisplayScaleHook | undefined;
}

export function uiTextMetricsOf(world: World): UiTextMetrics {
    return world.resources.tryGet(UiLayoutHooks)?.text ?? COLUMN_METRICS;
}
