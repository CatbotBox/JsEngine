import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiLayout} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {SwarmHud} from "./hudComponents";
import type {HudFrame} from "./hudValues";
import {gameOverLines} from "./bannerLines";
import {gameOverScoreTableLines} from "./hudScoreTables";
import {paintLabel, showLabelText} from "./hudLabels";
import {nextUnlockLines} from "./nextUnlock";

const LINE_SEPARATOR = "\n";
const NO_PADDING = 0;
const BUTTON_ROWS = 1;
const TOP_AND_BOTTOM = 2;

export class HudGameOver {
    private _root: Entity = NULL_ENTITY;
    private _text: Entity = NULL_ENTITY;
    private _menu: Entity = NULL_ENTITY;
    private _prompt: Entity = NULL_ENTITY;
    private _shown: boolean | undefined;

    public get root(): Entity {
        return this._root;
    }

    public bindTo(hud: SwarmHud | undefined): void {
        this._root = hud?.gameOver ?? NULL_ENTITY;
        this._text = hud?.gameOverText ?? NULL_ENTITY;
        this._menu = hud?.gameOverMenu ?? NULL_ENTITY;
        this._prompt = hud?.gameOverPrompt ?? NULL_ENTITY;
        this._shown = undefined;
    }

    public show(world: World, frame: HudFrame, values: HudValues, promptLines: readonly string[]): void {
        const {color, clearHudRows} = frame.swarmConfig.hud.gameOver;
        const rows = frame.rows - clearHudRows * TOP_AND_BOTTOM - this.paddingRows(world, this._root) - this.paddingRows(world, this._menu) - BUTTON_ROWS - promptLines.length;
        paintLabel(world, this._text, color);
        showLabelText(world, this._text, this.fittedLines(world, frame, values, rows, frame.columns - this.paddingColumns(world)).join(LINE_SEPARATOR));
        paintLabel(world, this._prompt, color);
        showLabelText(world, this._prompt, promptLines.join(LINE_SEPARATOR));
    }

    public setShown(world: World, shown: boolean): void {
        if (this._root === NULL_ENTITY || shown === this._shown) return;
        this._shown = shown;
        commandBufferOf(world).setEnabledState(this._root, shown);
    }

    private fittedLines(world: World, frame: HudFrame, values: HudValues, rows: number, columns: number): string[] {
        const swarmConfig = frame.swarmConfig, banner = swarmConfig.hud.gameOver, state = frame.state;
        const unlockLines = nextUnlockLines(world, swarmConfig, state, frame.names.difficulty);
        let lines: string[] = [];
        for (const layout of banner.layouts) {
            const scoreLines = gameOverScoreTableLines(world, swarmConfig, frame.names.difficulty, layout.scoreRows);
            lines = gameOverLines(banner, layout, swarmConfig.augments.list, state, values, scoreLines, unlockLines, columns);
            if (lines.length <= rows) return lines;
        }
        return lines;
    }

    private paddingRows(world: World, entity: Entity): number {
        const layout = world.entityManager.getComponent<UiLayout>(entity, UiLayout);
        return layout === undefined ? NO_PADDING : layout.paddingTop + layout.paddingBottom;
    }

    private paddingColumns(world: World): number {
        const layout = world.entityManager.getComponent<UiLayout>(this._root, UiLayout);
        return layout === undefined ? NO_PADDING : layout.paddingLeft + layout.paddingRight;
    }
}
