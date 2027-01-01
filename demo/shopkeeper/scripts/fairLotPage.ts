import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {formatHudText, showUiNode, UiFocus, UiInteractable, writeUiText} from "@jsengine/engine/ui";
import {cueMenu, MenuCue, MenuStep} from "@jsengine/engine/ui/gameMenu";
import {LotRow, ShopFairLotPage, ShopHintKind, ShopHintText, ShopLotRow, ShopMenuAction, ShopStepArrow} from "./components";
import {CONFIG_FILE} from "./configFile";
import {sendNothing, setFairLot} from "./fairAuction";
import {changedChoice, openingChoiceOf, reachOf} from "./fairLotChoice";
import type {LotChoice} from "./fairLotChoice";
import {listPriceOf, stockOf} from "./goods";
import {showLotPictures} from "./lotPictures";
import {ShopPageSystem} from "./menuPage";
import {ShopPage} from "./runRequests";
import {ShopActionSystem} from "./shopActionSystem";
import {clickedArrowStep, clickedComponent, sideStepsOf} from "./stepArrows";
import {crowdLineOf, fairCrowdOn, lastYearGoldOf} from "./townFair";
import {ShopConfig, ShopPeople, ShopState} from "../generated/resources";

const PREFAB_FIELD = "ShopConfig.fairLotPrefab";
const PANELS = {panel: ShopFairLotPage};
const ARROWS = {read: {arrow: ShopStepArrow, lotRow: ShopLotRow}, write: {interactable: UiInteractable}};
const NONE = 0;
const ONE_UP = 1;
const LINE_BREAK = "\n";

export class ShopFairLotSystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopFairLotPage]);
    private readonly _arrows = this.createEntityQuery([ShopStepArrow, ShopLotRow, UiInteractable]);
    private _choice: LotChoice | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem];
    }

    protected page(): ShopPage {
        return ShopPage.FairLot;
    }

    protected prefab({fairLotPrefab}: ShopConfig): PrefabAsset {
        return requirePrefab(fairLotPrefab, PREFAB_FIELD, CONFIG_FILE);
    }

    protected override opened(): void {
        this._choice = openingChoiceOf(this.world.resources.get(ShopConfig), this.world.resources.get(ShopPeople), this.world.resources.get(ShopState));
        if (this._choice === undefined) this.menu.focus(ShopMenuAction.ClosePage);
    }

    protected run(action: ShopMenuAction | undefined): void {
        if (this._choice !== undefined && this.answered(action, this._choice)) {
            this.close();
            return;
        }
        if (this._choice !== undefined) this._choice = this.stepped(action, this._choice);
        const panel = this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
        if (panel !== undefined) this.show(panel, this._choice);
    }

    private answered(action: ShopMenuAction | undefined, {item, count, lowestGold}: LotChoice): boolean {
        if (action === ShopMenuAction.SendLot) setFairLot(this.world, item, count, lowestGold);
        else if (action === ShopMenuAction.SendNothing) sendNothing(this.world);
        else return false;
        return true;
    }

    private stepped(action: ShopMenuAction | undefined, choice: LotChoice): LotChoice {
        const arrowSteps = clickedArrowStep(this.world), sideSteps = sideStepsOf(this.world, this.actions);
        if (arrowSteps !== NONE) {
            const row = clickedComponent(this.world, ShopLotRow)?.row;
            this.menu.focus((_, entity) => this.rowOf(entity) === row);
            return this.changed(choice, row, arrowSteps);
        }
        if (action === ShopMenuAction.ChangeLot) return this.changed(choice, this.rowOf(this.menu.chosen), ONE_UP);
        if (sideSteps === NONE) return choice;
        if (this.menu.focusedAction() !== ShopMenuAction.ChangeLot) {
            this.menu.step(sideSteps > NONE ? MenuStep.Next : MenuStep.Previous, button => button.action !== ShopMenuAction.ChangeLot);
            return choice;
        }
        const changed = this.changed(choice, this.rowOf(this.world.resources.getOrCreate(UiFocus).focused), sideSteps);
        if (changed !== choice) cueMenu(this.world, MenuCue.Move);
        return changed;
    }

    private rowOf(entity: Entity): LotRow | undefined {
        return this.entityManager.getComponent<ShopLotRow>(entity, ShopLotRow)?.row;
    }

    private changed(choice: LotChoice, rowOrUndefined: LotRow | undefined, steps: number): LotChoice {
        if (rowOrUndefined === undefined) return choice;
        return changedChoice(this.world.resources.get(ShopConfig), this.world.resources.get(ShopPeople), this.world.resources.get(ShopState), choice, rowOrUndefined, steps);
    }

    private show(panel: Readonly<ShopFairLotPage>, choiceOrUndefined: LotChoice | undefined): void {
        const config = this.world.resources.get(ShopConfig), people = this.world.resources.get(ShopPeople), state = this.world.resources.get(ShopState), crowd = fairCrowdOn(people, state, state.day), {lotPage} = people.fair;
        const chooses = choiceOrUndefined !== undefined, hint = this.entityManager.getComponent<ShopHintText>(panel.hint, ShopHintText), kind = chooses ? ShopHintKind.FairLot : ShopHintKind.EmptyFairLot;
        for (const entity of [panel.choice, panel.prices, panel.risk, panel.send, panel.sendNothing]) showUiNode(this.world, entity, chooses);
        showUiNode(this.world, panel.empty, !chooses);
        if (hint !== undefined && hint.hint !== kind) hint.hint = kind;
        if (crowd !== undefined) {
            writeUiText(this.world, panel.title, formatHudText(lotPage.title, {crowd: crowd.name}));
            writeUiText(this.world, panel.crowd, crowdLineOf(config, people, crowd));
        }
        writeUiText(this.world, panel.empty, lotPage.emptyShelf);
        writeUiText(this.world, panel.risk, lotPage.risk);
        if (choiceOrUndefined !== undefined) this.showChoice(panel, choiceOrUndefined, config, people, state);
    }

    private showChoice(panel: Readonly<ShopFairLotPage>, choice: LotChoice, config: ShopConfig, people: ShopPeople, state: ShopState): void {
        const {lotPage, mostListGold} = people.fair, {item, count, lowestGold} = choice, lastYear = lastYearGoldOf(config, people, state, state.day, choice);
        writeUiText(this.world, panel.goods, config.items[item].name);
        writeUiText(this.world, panel.count, formatHudText(lotPage.onShelf, {count, stock: stockOf(state, item)}));
        writeUiText(this.world, panel.price, formatHudText(lotPage.price, {gold: lowestGold}));
        const listPrice = formatHudText(lotPage.listPrice, {gold: listPriceOf(config, [choice]), most: mostListGold});
        writeUiText(this.world, panel.prices, lastYear === undefined ? listPrice : [formatHudText(lotPage.lastYear, {lowest: lastYear.lowest, highest: lastYear.highest}), listPrice].join(LINE_BREAK));
        showLotPictures(this.world, this.menu.entities, {item, count});
        this._arrows.stream(ARROWS, ENTITIES_INCLUDING_DISABLED).consume(({arrow, lotRow, interactable}) => {
            const reach = reachOf(config, people, state, choice, lotRow.row), disabled = !(arrow.step > NONE ? reach.higher : reach.lower);
            if (interactable.disabled !== disabled) interactable.disabled = disabled;
        });
    }
}
