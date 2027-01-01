import {Component, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import type {TextColor} from "@jsengine/engine/rendering";
import type {Int} from "@jsengine/engine/scene";
import {UiBox, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleUiStyle} from "../generated/resources";
import {MARBLE_CATEGORY} from "./components";
import {MarbleLookPartSystem} from "./lookParts";
import {LevelSelect} from "./menuComponents";
import {marbleProgressOf} from "./progress";
import {setHasUnlockedLevel} from "./unlockedSets";

export class WorldTab extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public setIndex: Int = 0;
}

const HIDDEN = false;
const SELECT_ROWS = {read: {select: LevelSelect}};
const TAB_ROWS = {read: {tab: WorldTab}, write: {label: UiText, box: UiBox}};
const WITH_ENTITIES = {includeEntity: true} as const;

interface TabRow {
    readonly entity: Entity;
    readonly tab: Readonly<Pick<WorldTab, "setIndex">>;
    readonly label: UiText;
    readonly box: UiBox;
}

export class MarbleWorldTabSystem extends System {
    private readonly _selects = this.createEntityQuery([LevelSelect]);
    private readonly _tabs = this.createEntityQuery([WorldTab, UiText, UiBox]);
    private readonly _unused: Entity[] = [];
    private _shownSet = 0;
    private _config!: MarbleConfig;
    private _style!: MarbleUiStyle;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleLookPartSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleUiStyle);
        this.requireAnyForUpdate(this._tabs);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(MarbleConfig);
        this._style = this.world.resources.get(MarbleUiStyle);
        this._selects.stream(SELECT_ROWS).consume(({select}) => {
            this._shownSet = select.setIndex;
        });
        this._unused.length = 0;
        this._tabs.stream(TAB_ROWS, WITH_ENTITIES).consume(this.paint);
        for (const tab of this._unused) this.entityManager.setEnabledState(tab, HIDDEN);
    }

    private worldColorOf(setIndex: number): TextColor {
        const colors = this._style.worldColors;
        return colors[setIndex % colors.length];
    }

    private readonly paint = ({entity, tab, label, box}: TabRow): typeof Unchanged | undefined => {
        const set = this._config.levelSets[tab.setIndex], button = this._style.button;
        if (set === undefined) {
            this._unused.push(entity);
            return Unchanged;
        }
        const shown = tab.setIndex === this._shownSet, color = this.worldColorOf(tab.setIndex);
        const open = setHasUnlockedLevel(this._config, marbleProgressOf(this.world).data, tab.setIndex);
        const text = shown ? button.selectedText : open ? color : button.lockedText, fill = shown ? color : button.fill;
        if (label.text === set.name && label.foreground === text && box.background === fill) return Unchanged;
        label.text = set.name;
        label.foreground = text;
        box.background = fill;
        box.hoveredBackground = shown ? color : button.hoverFill;
        return undefined;
    };
}
