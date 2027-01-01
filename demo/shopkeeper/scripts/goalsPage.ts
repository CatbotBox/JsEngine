import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import {MenuAxis} from "@jsengine/engine/ui/gameMenu";
import {ShopGoalRow, ShopGoalsPage, ShopMenuAction} from "./components";
import {CONFIG_FILE} from "./configFile";
import {ShopPageSystem} from "./menuPage";
import {ShopPage, shopRunRequestsOf} from "./runRequests";
import {decorUnlockedBy} from "./shopDecor";
import {goalDescription, hasEarnedGoal} from "./shopGoals";
import {ShopConfig} from "../generated/resources";

const PREFAB_FIELD = "ShopConfig.goalsPrefab";
const PANELS = {panel: ShopGoalsPage};
const ROWS = {read: {row: ShopGoalRow}};

export class ShopGoalsSystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopGoalsPage]);
    private readonly _rows = this.createEntityQuery([ShopGoalRow]);

    protected page(): ShopPage {
        return ShopPage.Goals;
    }

    protected prefab({goalsPrefab}: ShopConfig): PrefabAsset {
        return requirePrefab(goalsPrefab, PREFAB_FIELD, CONFIG_FILE);
    }

    protected override axis(): MenuAxis {
        return MenuAxis.Both;
    }

    protected run(action: ShopMenuAction | undefined): void {
        if (action === ShopMenuAction.Decorate) shopRunRequestsOf(this.world).page = ShopPage.Decorate;
        const panel = this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
        if (panel !== undefined) this.show(panel);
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
