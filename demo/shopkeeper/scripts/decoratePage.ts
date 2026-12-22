import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {UiEvents, UiFocus} from "@jsengine/engine/ui";
import {ShopDecoratePage, ShopDecorButton, ShopMenuAction} from "./components";
import {enabledMenuActionOf} from "./menuButtons";
import {NO_MENU_STEP} from "./menuInput";
import {ShopPageSystem} from "./menuPage";
import type {PageInput} from "./menuPage";
import {ShopPage} from "./runRequests";
import {chosenDecorOf, stepDecor, unlockedDecorOf} from "./shopDecor";
import {setUiShown, showUiText} from "./uiWrites";
import {ShopConfig} from "../generated/config";

const PANELS = {panel: ShopDecoratePage};
const BUTTONS = {read: {button: ShopDecorButton}};
const ONLY_OPTION = 1;
const NONE = 0;

export class ShopDecorateSystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopDecoratePage]);
    private readonly _buttons = this.createEntityQuery([ShopDecorButton]);

    protected page(): ShopPage {
        return ShopPage.Decorate;
    }

    protected prefabField(): string {
        return "ShopConfig.decoratePrefab";
    }

    protected prefabOrUndefined(config: ShopConfig): PrefabAsset | undefined {
        return config.decoratePrefab;
    }

    protected firstFocusRoot(): Entity {
        return this.panel()?.choices ?? NULL_ENTITY;
    }

    protected override back(): void {
        this.turnTo(ShopPage.Goals);
    }

    protected run({action, rowSteps, sideSteps}: PageInput): void {
        const panel = this.panel();
        if (panel === undefined) return;
        const pressed = action === ShopMenuAction.ChangeDecor ? this.pressedButton() : undefined;
        if (pressed !== undefined) this.change(pressed, pressed.step);
        this.moveFocus(panel.choices, rowSteps);
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        const row = sideSteps === NO_MENU_STEP || !this.entityManager.exists(focused) ? undefined : this.entityManager.getComponent<ShopDecorButton>(focused, ShopDecorButton);
        if (row !== undefined) this.change(row, sideSteps);
        this.show(panel);
    }

    private panel(): Readonly<ShopDecoratePage> | undefined {
        return this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
    }

    private pressedButton(): Readonly<ShopDecorButton> | undefined {
        const clicked = this.world.resources.tryGet(UiEvents)?.of("click").find(({target}) => enabledMenuActionOf(this.world, target) === ShopMenuAction.ChangeDecor);
        return this.entityManager.getComponent<ShopDecorButton>(clicked?.target ?? this.world.resources.getOrCreate(UiFocus).focused, ShopDecorButton);
    }

    private change({slot}: Readonly<ShopDecorButton>, steps: number): void {
        const decorSlot = this.world.resources.get(ShopConfig).decorSlots[slot];
        if (decorSlot !== undefined) stepDecor(this.world, decorSlot, steps);
    }

    private show(panel: Readonly<ShopDecoratePage>): void {
        const {decorSlots} = this.world.resources.get(ShopConfig), unlockable = decorSlots.flatMap(({options}) => options).filter(({goal}) => goal !== undefined).length;
        const unlocked = decorSlots.reduce((total, slot) => total + unlockedDecorOf(this.world, slot).filter(({goal}) => goal !== undefined).length, NONE);
        showUiText(this.world, panel.note, unlocked === unlockable ? "Everything is unlocked." : `${unlocked} of ${unlockable} extras unlocked.\nReach goals for more.`);
        this._buttons.stream(BUTTONS, ENTITIES_INCLUDING_DISABLED).forEach(({entity, button}) => {
            const slot = decorSlots[button.slot];
            if (slot === undefined) {
                setUiShown(this.world, entity, false);
                return;
            }
            if (button.names) showUiText(this.world, entity, chosenDecorOf(this.world, slot).name);
            else setUiShown(this.world, entity, unlockedDecorOf(this.world, slot).length > ONLY_OPTION);
        });
    }
}
