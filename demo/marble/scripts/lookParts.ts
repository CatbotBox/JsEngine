import {Component, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {UI_LOOKS, UiLayout, uiLookOf, UiSize} from "@jsengine/engine/ui";
import {MARBLE_CATEGORY} from "./components";

export const PartLook = {
    Window: "window",
    Terminal: "terminal",
} as const;

export type PartLook = typeof PartLook[keyof typeof PartLook];

export const WindowDirection = {
    Keep: "keep",
    Row: "row",
} as const;

export type WindowDirection = typeof WindowDirection[keyof typeof WindowDirection];

export const KEEP_UNITS = -1;

export class LookPart extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public look: PartLook = PartLook.Window;
}

export class WindowLayout extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public width = KEEP_UNITS;
    public height = KEEP_UNITS;
    public gap = KEEP_UNITS;
    public paddingX = KEEP_UNITS;
    public paddingY = KEEP_UNITS;
    public direction: WindowDirection = WindowDirection.Keep;
}

const PART_ROWS = {read: {part: LookPart}};
const LAYOUT_ROWS = {read: {wanted: WindowLayout}, write: {layout: UiLayout}};
const SIZE_ROWS = {read: {wanted: WindowLayout}, write: {size: UiSize}};
const WITH_DISABLED_ENTITIES = {includeDisabled: true, includeEntity: true} as const;
const WITH_DISABLED = {includeDisabled: true} as const;

type Spacing = Readonly<Pick<WindowLayout, "gap" | "paddingX" | "paddingY" | "direction">>;
type Extent = Readonly<Pick<WindowLayout, "width" | "height">>;

function unitsOr(wanted: number, current: number): number {
    return wanted === KEEP_UNITS ? current : wanted;
}

export function spaceForWindow({wanted, layout}: {wanted: Spacing; layout: UiLayout}): typeof Unchanged | undefined {
    const gap = unitsOr(wanted.gap, layout.gap), paddingX = unitsOr(wanted.paddingX, layout.paddingLeft), paddingY = unitsOr(wanted.paddingY, layout.paddingTop);
    const direction = wanted.direction === WindowDirection.Keep ? layout.direction : wanted.direction;
    if (layout.direction === direction && layout.gap === gap && layout.paddingLeft === paddingX && layout.paddingTop === paddingY) return Unchanged;
    layout.direction = direction;
    layout.gap = gap;
    layout.paddingLeft = paddingX;
    layout.paddingRight = paddingX;
    layout.paddingTop = paddingY;
    layout.paddingBottom = paddingY;
    return undefined;
}

function resize({wanted, size}: {wanted: Extent; size: UiSize}): typeof Unchanged | undefined {
    const width = unitsOr(wanted.width, size.width), height = unitsOr(wanted.height, size.height);
    if (size.width === width && size.height === height) return Unchanged;
    size.width = width;
    size.height = height;
    return undefined;
}

export class MarbleLookPartSystem extends System {
    private readonly _parts = this.createEntityQuery([LookPart]);
    private readonly _layouts = this.createEntityQuery([WindowLayout, UiLayout]);
    private readonly _sizes = this.createEntityQuery([WindowLayout, UiSize]);
    private readonly _unwanted: Entity[] = [];
    private _look: PartLook = PartLook.Terminal;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    onUpdate(): void {
        this._look = uiLookOf(this.world) === UI_LOOKS.window ? PartLook.Window : PartLook.Terminal;
        this._unwanted.length = 0;
        this._parts.stream(PART_ROWS, WITH_DISABLED_ENTITIES).consume(this.collect);
        for (const entity of this._unwanted) {
            if (this.entityManager.exists(entity)) destroyWithDescendants(this.world, this.entityManager, entity);
        }
        if (this._look !== PartLook.Window) return;
        this._layouts.stream(LAYOUT_ROWS, WITH_DISABLED).consume(spaceForWindow);
        this._sizes.stream(SIZE_ROWS, WITH_DISABLED).consume(resize);
    }

    private readonly collect = ({entity, part}: {entity: Entity; part: Readonly<Pick<LookPart, "look">>}): void => {
        if (part.look !== this._look) this._unwanted.push(entity);
    };
}
