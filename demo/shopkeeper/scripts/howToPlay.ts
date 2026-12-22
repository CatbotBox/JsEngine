import {INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {ShopHowToPlay, ShopMenuAction} from "./components";
import {hintTextFor} from "./controlHints";
import {ShopPageSystem} from "./menuPage";
import type {PageInput} from "./menuPage";
import {ShopPage} from "./runRequests";
import {setUiShown, showUiText} from "./uiWrites";
import {ShopConfig} from "../generated/config";

const PANELS = {panel: ShopHowToPlay};
const FIRST_PAGE = 0;
const CONTROLS_PAGES = 1;
const PREVIOUS_PAGE = -1;
const NEXT_PAGE = 1;
const PAGE_NUMBER_OFFSET = 1;

export class ShopHowToPlaySystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopHowToPlay]);
    private _page = FIRST_PAGE;

    protected page(): ShopPage {
        return ShopPage.HowToPlay;
    }

    protected prefabField(): string {
        return "ShopConfig.howToPlay.prefab";
    }

    protected prefabOrUndefined(config: ShopConfig): PrefabAsset | undefined {
        return config.howToPlay.prefab;
    }

    protected firstFocusRoot(): Entity {
        return this.panel()?.back ?? NULL_ENTITY;
    }

    protected override opened(): void {
        this._page = FIRST_PAGE;
    }

    protected run({action, sideSteps}: PageInput): void {
        const panel = this.panel();
        if (panel === undefined) return;
        this.turnPages(sideSteps);
        if (action === ShopMenuAction.PreviousPage) this.turnPages(PREVIOUS_PAGE);
        if (action === ShopMenuAction.NextPage) this.turnPages(NEXT_PAGE);
        this.showPage(panel);
    }

    private panel(): Readonly<ShopHowToPlay> | undefined {
        return this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
    }

    private pageCount(): number {
        return this.world.resources.get(ShopConfig).howToPlay.pages.length + CONTROLS_PAGES;
    }

    private turnPages(steps: number): void {
        this._page = Math.min(this.pageCount() - PAGE_NUMBER_OFFSET, Math.max(FIRST_PAGE, this._page + steps));
    }

    private showPage(panel: Readonly<ShopHowToPlay>): void {
        const {pages, controls} = this.world.resources.get(ShopConfig).howToPlay, page = pages[this._page], device = lastInputDeviceOf(this.world);
        const showsControls = page === undefined;
        showUiText(this.world, panel.title, `How to play: ${page?.title ?? controls.title}`);
        showUiText(this.world, panel.text, page?.text ?? "");
        showUiText(this.world, panel.page, `Page ${this._page + PAGE_NUMBER_OFFSET} of ${this.pageCount()}`);
        showUiText(this.world, panel.actions, controls.actions);
        showUiText(this.world, panel.buttons, hintTextFor(controls.buttons, device));
        showUiText(this.world, panel.note, hintTextFor(controls.note, device));
        setUiShown(this.world, panel.text, !showsControls);
        setUiShown(this.world, panel.controls, showsControls);
        setUiShown(this.world, panel.note, showsControls);
    }
}
