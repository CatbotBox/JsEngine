import {Component} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UI_LOOKS, UiLayout, uiLookOf, UiScale, UiSize} from "@jsengine/engine/ui";
import {MARBLE_CATEGORY} from "./components";
import {KEEP_UNITS, spaceForWindow, WindowLayout} from "./lookParts";

const UNSCALED = 1;

export class OfferedLayout extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public scale = UNSCALED;
    public height = KEEP_UNITS;
    public gap = KEEP_UNITS;
    public paddingY = KEEP_UNITS;
}

export function arrangeOffered(world: World, entity: Entity): void {
    const entityManager = world.entityManager, offered = entityManager.getComponent<OfferedLayout>(entity, OfferedLayout);
    if (offered === undefined || uiLookOf(world) !== UI_LOOKS.window) return;
    const {scale, height, gap, paddingY} = offered, wanted = entityManager.getComponent<WindowLayout>(entity, WindowLayout), layout = entityManager.getComponent<UiLayout>(entity, UiLayout);
    if (wanted !== undefined && layout !== undefined) spaceForWindow({wanted: Object.assign(wanted, {height, gap, paddingY}), layout});
    const present = entityManager.getComponent<UiScale>(entity, UiScale);
    if (present === undefined) entityManager.addComponent(entity, Object.assign(new UiScale(), {scale}));
    else present.scale = scale;
    if (height !== KEEP_UNITS && !entityManager.hasComponent(entity, UiSize)) entityManager.addComponent(entity, Object.assign(new UiSize(), {heightMode: "fixed", height}));
}
