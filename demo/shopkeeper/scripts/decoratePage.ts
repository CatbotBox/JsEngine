import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {showUiNode, UiFocus, writeUiText} from "@jsengine/engine/ui";
import {cueMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {ShopDecoratePage, ShopDecorButton, ShopMenuAction} from "./components";
import {CONFIG_FILE} from "./configFile";
import {ShopGoalsSystem} from "./goalsPage";
import {ShopPageSystem} from "./menuPage";
import {ShopPage} from "./runRequests";
import {chosenDecorOf, stepDecor, unlockedDecorOf} from "./shopDecor";
import {clickedComponent, sideStepsOf} from "./stepArrows";
import {ShopConfig} from "../generated/resources";

const PREFAB_FIELD = "ShopConfig.decoratePrefab";
const PANELS = {panel: ShopDecoratePage};
const BUTTONS = {read: {button: ShopDecorButton}};
const ONLY_OPTION = 1;
const NEXT_OPTION = 1;
const NONE = 0;

export class ShopDecorateSystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopDecoratePage]);
    private readonly _buttons = this.createEntityQuery([ShopDecorButton]);

    protected page(): ShopPage {
        return ShopPage.Decorate;
    }

    protected prefab({decoratePrefab}: ShopConfig): PrefabAsset {
        return requirePrefab(decoratePrefab, PREFAB_FIELD, CONFIG_FILE);
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopGoalsSystem];
    }

    protected override pageBehind(): ShopPage {
        return ShopPage.Goals;
    }

    protected run(action: ShopMenuAction | undefined): void {
        const steps = sideStepsOf(this.world, this.actions), arrow = action === undefined ? clickedComponent(this.world, ShopDecorButton) : undefined;
        if (action === ShopMenuAction.ChangeDecor) this.change(this.rowOf(this.menu.chosen), NEXT_OPTION);
        else if (arrow !== undefined) {
            cueMenu(this.world, MenuCue.Confirm);
            this.change(arrow, arrow.step);
        } else if (steps !== NONE && this.menu.focusedAction() === ShopMenuAction.ChangeDecor) this.change(this.rowOf(this.world.resources.getOrCreate(UiFocus).focused), steps);
        const panel = this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
        if (panel !== undefined) this.show(panel);
    }

    private rowOf(entity: Entity): Readonly<ShopDecorButton> | undefined {
        return this.entityManager.getComponent<ShopDecorButton>(entity, ShopDecorButton);
    }

    private change(buttonOrUndefined: Readonly<ShopDecorButton> | undefined, steps: number): void {
        const decorSlot = buttonOrUndefined === undefined ? undefined : this.world.resources.get(ShopConfig).decorSlots[buttonOrUndefined.slot];
        if (decorSlot !== undefined) stepDecor(this.world, decorSlot, steps);
    }

    private show(panel: Readonly<ShopDecoratePage>): void {
        const {decorSlots} = this.world.resources.get(ShopConfig), unlockable = decorSlots.flatMap(({options}) => options).filter(({goal}) => goal !== undefined).length;
        const unlocked = decorSlots.reduce((total, slot) => total + unlockedDecorOf(this.world, slot).filter(({goal}) => goal !== undefined).length, NONE);
        writeUiText(this.world, panel.note, unlocked === unlockable ? "Everything is unlocked." : `${unlocked} of ${unlockable} extras unlocked.\nReach goals for more.`);
        this._buttons.stream(BUTTONS, ENTITIES_INCLUDING_DISABLED).forEach(({entity, button}) => {
            const slot = decorSlots[button.slot];
            if (slot === undefined) {
                showUiNode(this.world, entity, false);
                return;
            }
            if (button.names) writeUiText(this.world, entity, chosenDecorOf(this.world, slot).name);
            else showUiNode(this.world, entity, unlockedDecorOf(this.world, slot).length > ONLY_OPTION);
        });
    }
}
