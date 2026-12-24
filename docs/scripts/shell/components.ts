import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";

export enum ReaderAction {
    ToggleMenu = "toggleMenu",
    OpenSearch = "openSearch",
    ClosePanel = "closePanel",
    SwitchTheme = "switchTheme",
    TryAgain = "tryAgain",
    OpenPlainPage = "openPlainPage",
}

export class ReaderButton extends Component {
    public action: ReaderAction = ReaderAction.ToggleMenu;

    public static of(action: ReaderAction): ReaderButton {
        return Object.assign(new ReaderButton(), {action});
    }
}

export class PageLink extends Component {
    public address = "";
    public heading = "";

    public static to(address: string, heading: string): PageLink {
        return Object.assign(new PageLink(), {address, heading});
    }
}

export class ReaderShell extends Component {
    public screen: Entity = NULL_ENTITY;
    public bar: Entity = NULL_ENTITY;
    public barMenu: Entity = NULL_ENTITY;
    public barTitle: Entity = NULL_ENTITY;
    public barSearch: Entity = NULL_ENTITY;
    public page: Entity = NULL_ENTITY;
    public backdrop: Entity = NULL_ENTITY;
    public menu: Entity = NULL_ENTITY;
    public menuShow: Entity = NULL_ENTITY;
    public menuClose: Entity = NULL_ENTITY;
    public menuCloseText: Entity = NULL_ENTITY;
    public menuSearch: Entity = NULL_ENTITY;
    public menuList: Entity = NULL_ENTITY;
    public menuKeys: Entity = NULL_ENTITY;
    public menuPlain: Entity = NULL_ENTITY;
    public menuTheme: Entity = NULL_ENTITY;
    public menuThemeText: Entity = NULL_ENTITY;
    public search: Entity = NULL_ENTITY;
    public searchField: Entity = NULL_ENTITY;
    public searchClose: Entity = NULL_ENTITY;
    public searchStatus: Entity = NULL_ENTITY;
    public searchResults: Entity = NULL_ENTITY;
    public notice: Entity = NULL_ENTITY;
    public noticeText: Entity = NULL_ENTITY;
}
