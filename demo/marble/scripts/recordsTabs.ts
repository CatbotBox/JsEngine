import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiFocus} from "@jsengine/engine/ui";
import {UI_HAIRLINE_EDGES, UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import {MarbleUiStyle} from "../generated/resources";
import {RecordsTab} from "./menuComponents";
import {MarbleMenuSelectionSystem} from "./menuSelection";

const TAB_ROWS = {read: {tab: RecordsTab}, write: {button: UiButton, paint: UiBoxPaint}};
const WITH_ENTITIES = {includeEntity: true} as const;
const FIRST_WORLD = 0;

interface TabRow {
    readonly entity: Entity;
    readonly tab: Readonly<Pick<RecordsTab, "shown">>;
    readonly button: UiButton;
    readonly paint: UiBoxPaint;
}

export class MarbleRecordsTabSystem extends System {
    private readonly _tabs = this.createEntityQuery([RecordsTab, UiButton, UiBoxPaint]);
    private _style!: MarbleUiStyle;
    private _focus!: UiFocus;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleMenuSelectionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleUiStyle);
        this.requireResourceForUpdate(UiFocus);
        this.requireAnyForUpdate(this._tabs);
    }

    onUpdate(): void {
        this._style = this.world.resources.get(MarbleUiStyle);
        this._focus = this.world.resources.get(UiFocus);
        this._tabs.stream(TAB_ROWS, WITH_ENTITIES).consume(this.paintTab);
    }

    private readonly paintTab = ({entity, tab, button, paint}: TabRow): typeof Unchanged | undefined => {
        const style = this._style.button, mark: TextColor = this._style.worldColors[FIRST_WORLD], focused = this._focus.focusVisible && this._focus.focused === entity;
        const text = tab.shown || focused ? style.selectedText : style.text, fill = tab.shown ? mark : style.fill;
        const hoverFill = focused ? style.selectedHoverFill : tab.shown ? mark : style.hoverFill, edges = tab.shown ? UI_HAIRLINE_EDGES.all : UI_HAIRLINE_EDGES.none;
        if (button.foreground === text && button.background === fill && button.hoveredBackground === hoverFill && paint.hairlineEdges === edges) return Unchanged;
        button.foreground = text;
        button.background = fill;
        button.hoveredBackground = hoverFill;
        paint.hairlineEdges = edges;
        paint.hairlineColor = mark;
        return undefined;
    };
}
