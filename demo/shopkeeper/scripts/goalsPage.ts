import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import {ShopGoalRow, ShopGoalsPage, ShopMenuAction} from "./components";
import {ShopPageSystem} from "./menuPage";
import type {PageInput} from "./menuPage";
import {ShopPage} from "./runRequests";
import {decorUnlockedBy} from "./shopDecor";
import {goalDescription, hasEarnedGoal} from "./shopGoals";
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
        writeUiText(this.world, panel.title, `Goals: ${earned} of ${goals.length} reached`);
        this._rows.stream(ROWS, ENTITIES_INCLUDING_DISABLED).forEach(({entity, row}) => {
            const goal = goals[row.slot];
            showUiNode(this.world, entity, goal !== undefined);
            if (goal === undefined) return;
            const reached = hasEarnedGoal(this.world, goal.id), foreground = reached ? row.reachedForeground : row.openForeground;
            writeUiText(this.world, row.name, `${reached ? "[x]" : "[  ]"} ${goal.name}`, foreground);
            writeUiText(this.world, row.description, goalDescription(goal), foreground);
            writeUiText(this.world, row.reward, decorUnlockedBy(config, goal.id)?.name ?? "", foreground);
        });
    }
}
