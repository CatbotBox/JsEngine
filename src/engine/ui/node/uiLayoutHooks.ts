import {Resource} from "../../core";
import type {Entity, EntityManager} from "../../core";
import type {FlexCaps} from "../layout/flexLayout";
import type {FlexScrollStyle} from "../layout/flexStyle";

export interface UiScrollLayoutHook {
    createCaps(): FlexCaps;
    requireScrollAxis(entityManager: EntityManager, entity: Entity, scroll: Readonly<FlexScrollStyle>): void;
}

export class UiLayoutHooks extends Resource {
    public scroll: UiScrollLayoutHook | undefined;
}
