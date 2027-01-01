import {INCLUDING_DISABLED} from "@jsengine/engine/core";
import {hintTextFor, lastInputDeviceOf} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import {ShopHowToPlay} from "./components";
import {CONFIG_FILE} from "./configFile";
import {ShopPageSystem} from "./menuPage";
import {ShopPage} from "./runRequests";
import {clickedArrowStep, sideStepsOf} from "./stepArrows";
import {ShopConfig} from "../generated/resources";

const PREFAB_FIELD = "ShopConfig.howToPlay.prefab";
const PANELS = {panel: ShopHowToPlay};
const FIRST_PAGE = 0;
const CONTROLS_PAGES = 1;
const PAGE_NUMBER_OFFSET = 1;

export class ShopHowToPlaySystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopHowToPlay]);
    private _page = FIRST_PAGE;

    protected page(): ShopPage {
        return ShopPage.HowToPlay;
    }

    protected prefab({howToPlay}: ShopConfig): PrefabAsset {
        return requirePrefab(howToPlay.prefab, PREFAB_FIELD, CONFIG_FILE);
    }

    protected override opened(): void {
        this._page = FIRST_PAGE;
    }

    protected run(): void {
        this.turnPages(sideStepsOf(this.world, this.actions) + clickedArrowStep(this.world));
        const panel = this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
        if (panel !== undefined) this.showPage(panel);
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
        writeUiText(this.world, panel.title, `How to play: ${page?.title ?? controls.title}`);
        writeUiText(this.world, panel.text, page?.text ?? "");
        writeUiText(this.world, panel.page, `Page ${this._page + PAGE_NUMBER_OFFSET} of ${this.pageCount()}`);
        writeUiText(this.world, panel.actions, controls.actions);
        writeUiText(this.world, panel.buttons, hintTextFor(controls.buttons, device));
        writeUiText(this.world, panel.note, hintTextFor(controls.note, device));
        showUiNode(this.world, panel.text, !showsControls);
        showUiNode(this.world, panel.controls, showsControls);
        showUiNode(this.world, panel.note, showsControls);
    }
}
