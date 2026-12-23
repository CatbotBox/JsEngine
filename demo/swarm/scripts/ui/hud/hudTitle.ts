import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {UiLayout} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {drawsInCells} from "../look/uiSpace";
import {titleInfoOf} from "../title/titleInfo";
import {arrangeTitle, fittedInfo} from "../title/titleLayout";
import {titleLogoRowsOf} from "../title/titleLogo";
import {selectionPromptLines} from "../title/titleText";
import type {SwarmHud} from "./hudComponents";
import {SwarmShipSelection} from "./hudPanelComponents";
import {paintLabel, showLabelText, showNode, showOptionalLines} from "./hudLabels";
import {showTable} from "./hudTable";
import {showTitleSelection} from "./hudTitleSelection";
import type {HudFrame} from "./hudValues";

const LINE_SEPARATOR = "\n";
const CELLS_BUTTON_ROWS = 1;
const LOOSE_BUTTON_ROWS = 1.75;
const NO_CHILDREN: readonly Entity[] = [];
const LOGO_SHOWN = true;

export class HudTitle {
    private _hud: SwarmHud | undefined;

    public get hasSelection(): boolean {
        return this._hud !== undefined && this._hud.selection !== NULL_ENTITY;
    }

    public bindTo(hud: SwarmHud | undefined): void {
        this._hud = hud;
    }

    public show(world: World, frame: HudFrame, hints: HudValues, quitArmed: boolean, startsOnConfirm: boolean): void {
        const hud = this._hud, nodes = hud === undefined ? undefined : world.entityManager.getComponent<SwarmShipSelection>(hud.selection, SwarmShipSelection);
        if (hud === undefined || nodes === undefined) return;
        const config = frame.swarmConfig, colors = config.hud.colors, choice = showTitleSelection(world, nodes, config);
        const canStart = choice.shipUnlocked && choice.difficultyUnlocked;
        paintLabel(world, hud.promptText, canStart && !quitArmed ? colors.dim : colors.gold);
        showLabelText(world, hud.promptText, selectionPromptLines(config, choice, hints, quitArmed, startsOnConfirm).join(LINE_SEPARATOR));
        const space = arrangeTitle(world, hud.titlePanel, nodes.body, config.hud), info = titleInfoOf(world, config, hints);
        showNode(world, hud.selection, info === undefined);
        showNode(world, hud.banner, info !== undefined);
        if (info === undefined) {
            showNode(world, hud.titleLogo, LOGO_SHOWN);
            return;
        }
        const fit = fittedInfo(space, info, this.menuRows(world, nodes.menu), titleLogoRowsOf(world, hud.titleLogo, config.hud.logo));
        const layout = world.entityManager.getComponent<UiLayout>(hud.banner, UiLayout);
        if (layout !== undefined && layout.gap !== fit.gapRows) layout.gap = fit.gapRows;
        showNode(world, hud.titleLogo, fit.logoShown);
        showOptionalLines(world, hud.bannerTitle, info.heading);
        showOptionalLines(world, hud.bannerBody, info.body);
        showTable(world, hud.bannerTable, info.columns);
        showOptionalLines(world, hud.bannerNote, info.note);
    }

    private menuRows(world: World, menu: Entity): number {
        const entities = world.entityManager, buttons = entities.getComponent<Children>(menu, Children)?.children ?? NO_CHILDREN;
        return buttons.filter(button => entities.isEnabled(button)).length * (drawsInCells(world) ? CELLS_BUTTON_ROWS : LOOSE_BUTTON_ROWS);
    }
}
