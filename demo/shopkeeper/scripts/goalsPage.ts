import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {UiText} from "@jsengine/engine/ui";
import {ShopGoalRow, ShopGoalsPage, ShopMenuAction} from "./components";
import {ShopPageSystem} from "./menuPage";
import type {PageInput} from "./menuPage";
import {ShopPage} from "./runRequests";
import {decorUnlockedBy} from "./shopDecor";
import {goalDescription, hasEarnedGoal} from "./shopGoals";
import {setUiShown, showUiText} from "./uiWrites";
import {ShopConfig} from "../generated/config";

const PANELS = {panel: ShopGoalsPage};
const ROWS = {read: {row: ShopGoalRow}};

export class ShopGoalsSystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopGoalsPage]);
    private readonly _rows = this.createEntityQuery([ShopGoalRow]);

    protected page(): ShopPage {
        return ShopPage.Goals;
    }

    protected prefabField(): string {
        return "ShopConfig.goalsPrefab";
    }

    protected prefabOrUndefined(config: ShopConfig): PrefabAsset | undefined {
        return config.goalsPrefab;
    }

    protected firstFocusRoot(): Entity {
        return this.panel()?.buttons ?? NULL_ENTITY;
    }

    protected run({action, rowSteps, sideSteps}: PageInput): void {
        const panel = this.panel();
        if (panel === undefined) return;
        if (action === ShopMenuAction.Decorate) {
            this.turnTo(ShopPage.Decorate);
            return;
        }
        this.moveFocus(panel.buttons, rowSteps + sideSteps);
        this.show(panel);
    }

    private panel(): Readonly<ShopGoalsPage> | undefined {
        return this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
    }

    private show(panel: Readonly<ShopGoalsPage>): void {
        const config = this.world.resources.get(ShopConfig), {goals} = config, earned = goals.filter(({id}) => hasEarnedGoal(this.world, id)).length;
        showUiText(this.world, panel.title, `Goals: ${earned} of ${goals.length} reached`);
        this._rows.stream(ROWS, ENTITIES_INCLUDING_DISABLED).forEach(({entity, row}) => {
            const goal = goals[row.slot];
            setUiShown(this.world, entity, goal !== undefined);
            if (goal === undefined) return;
            const reached = hasEarnedGoal(this.world, goal.id), foreground = reached ? row.reachedForeground : row.openForeground;
            this.showCell(row.name, `${reached ? "[x]" : "[  ]"} ${goal.name}`, foreground);
            this.showCell(row.description, goalDescription(goal), foreground);
            this.showCell(row.reward, decorUnlockedBy(config, goal.id)?.name ?? "", foreground);
        });
    }

    private showCell(entity: Entity, text: string, foreground: number): void {
        showUiText(this.world, entity, text);
        const label = this.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.foreground !== foreground) label.foreground = foreground;
    }
}
