import type {Entity, World} from "@jsengine/engine/core";
import type {Input, InputAction} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {MarbleConfig, TitlePanel} from "../generated/config";
import type {MarbleState} from "../generated/config";
import type {ProjectInputActions} from "../generated/inputActions";
import {CoveringPanel} from "./coveringPanel";
import {MarbleMenuAction} from "./menuComponents";
import {chosenMenuEntity, enabledMenuButtonOf, MenuStep, navigateMenu} from "./menus";
import type {MenuButtonFinder} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";

export interface TitlePanelSetup {
    readonly kind: TitlePanel;
    readonly openAction: MarbleMenuAction;
    readonly prefabField: string;
    readonly prefabOf: (config: MarbleConfig) => PrefabAsset | undefined;
    readonly placeFocus?: () => boolean;
}

export class TitlePanelControl {
    private readonly _panel = new CoveringPanel();
    private readonly _focusOrder: Entity[] = [];
    private _focusPending = false;

    public constructor(private readonly _setup: TitlePanelSetup, private readonly _finder: Pick<MenuButtonFinder<never>, "focus">) {
    }

    public get isOpen(): boolean {
        return this._panel.isOpen;
    }

    public isSpawned(world: World): boolean {
        return this._panel.menu.isSpawned(world);
    }

    public openWhenChosen(world: World, state: MarbleState, input: Input, confirm: InputAction): boolean {
        const chosen = chosenMenuEntity(world, input, confirm);
        if (enabledMenuButtonOf(world, chosen)?.action !== this._setup.openAction) return false;
        const prefab = requirePrefab(this._setup.prefabOf(world.resources.get(MarbleConfig)), this._setup.prefabField, MARBLE_CONFIG_FILE);
        this._panel.open(world, prefab, chosen);
        this._focusPending = true;
        state.titlePanel = this._setup.kind;
        playMenuSound(world, MenuSound.Confirm);
        return true;
    }

    public ready(world: World, state: MarbleState): boolean {
        if (state.titlePanel !== this._setup.kind) {
            this.close(world, state);
            return false;
        }
        if (!this._panel.menu.isSpawned(world)) return false;
        if (this._focusPending && this.placeFocus(world)) this._focusPending = false;
        return true;
    }

    private placeFocus(world: World): boolean {
        return this._setup.placeFocus?.() ?? this._finder.focus(world, MarbleMenuAction.ClosePanel);
    }

    public navigate(world: World, input: Input, actions: ProjectInputActions): void {
        if (input.actionPressed(actions.navigateDown)) navigateMenu(world, this._panel.menu.root, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp)) navigateMenu(world, this._panel.menu.root, MenuStep.Previous, this._focusOrder);
    }

    public closeWithSound(world: World, state: MarbleState): void {
        playMenuSound(world, MenuSound.Back);
        this.close(world, state);
    }

    public leave(world: World, state: MarbleState): void {
        this._panel.closeLeavingCoveredHidden(world);
        this.forget(state);
    }

    private close(world: World, state: MarbleState): void {
        this._panel.close(world);
        this.forget(state);
    }

    private forget(state: MarbleState): void {
        this._focusPending = false;
        if (state.titlePanel === this._setup.kind) state.titlePanel = TitlePanel.None;
    }
}
