export type AttackerWish = "wait" | "play" | "attackAsPage";

export interface PageLook {
    readonly way: string;
    readonly loaded: boolean;
    readonly hasKey: boolean;
}

export interface PageAttackReport {
    readonly seen: readonly PageLook[];
    readonly keptHasKey: boolean;
    readonly ownersPageHasKey: boolean;
    readonly problem: string;
}

export const CONTROL_FLAG = "--control=";
export const EDITOR_FLAG = "--editor=";
export const GAME_FLAG = "--game=";
export const KEY_PART_FLAG = "--key-part=";
export const AUTOSTARTED = "&autostart=1";
export const WISH_PATH = "/wish";
export const REPORT_PATH = "/report";
export const PAGE_REPORT_PATH = "/page-report";
