import type {System, World} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig} from "../../../generated/resources";
import type {MenuConfig} from "../../../generated/resources";
import {TANKS_CONFIG_FILE} from "../../session";
import {TanksMenuButton} from "./menuComponents";
import type {TanksMenuAction} from "./menuComponents";

export type TanksMenu = GameMenu<TanksMenuButton>;

export interface MenuPageContent {
    readonly prefabField: string;
    readonly closeAction: TanksMenuAction;
    prefabOf(menu: MenuConfig): PrefabAsset | undefined;
    showText(world: World, menu: TanksMenu): void;
}

export class MenuPage {
    private readonly _menu: TanksMenu;
    private _textShown = false;

    public constructor(private readonly _system: System, private readonly _content: MenuPageContent) {
        this._menu = new GameMenu(_system, TanksMenuButton);
    }

    public get isOpen(): boolean {
        return this._menu.isOpen;
    }

    public open(): void {
        this._menu.openOver(requirePrefab(this._content.prefabOf(this._system.world.resources.get(TanksConfig).menu), this._content.prefabField, TANKS_CONFIG_FILE));
        this._textShown = false;
    }

    public run(): void {
        if (!this._textShown && this._menu.isSpawned) {
            this._textShown = true;
            this._content.showText(this._system.world, this._menu);
        }
        const closeAction = this._content.closeAction;
        if (this._menu.run(closeAction) !== closeAction) return;
        this._menu.close();
    }

    public close(): void {
        this._menu.close();
    }
}
