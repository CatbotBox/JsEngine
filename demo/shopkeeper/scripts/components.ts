import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {Int} from "@jsengine/engine/scene";
import {MenuButtonComponent, MenuCue} from "@jsengine/engine/ui/gameMenu";

const SHOP_CATEGORY = "Shop";

export const ShopAction = {
    AcceptOffer: "acceptOffer",
    CounterOffer: "counterOffer",
    Look: "look",
    AskLess: "askLess",
    AskMore: "askMore",
    Refuse: "refuse",
    BuyStock: "buyStock",
    BuyUpgrade: "buyUpgrade",
    NextDay: "nextDay",
    OpenShop: "openShop",
    SendToFair: "sendToFair",
    StartOver: "startOver",
    BackToTitle: "backToTitle",
} as const;

export type ShopAction = typeof ShopAction[keyof typeof ShopAction];

export const ShopListKind = {
    Stock: "stock",
    People: "people",
    Ledger: "ledger",
} as const;

export type ShopListKind = typeof ShopListKind[keyof typeof ShopListKind];

export const ShopMenuAction = {
    Continue: "continue",
    NewShop: "newShop",
    Quit: "quit",
    Pause: "pause",
    Resume: "resume",
    MusicVolume: "musicVolume",
    SoundVolume: "soundVolume",
    BackToTitle: "backToTitle",
    ToggleTips: "toggleTips",
    ToggleFullscreen: "toggleFullscreen",
    ToggleKeepScreenOn: "toggleKeepScreenOn",
    HowToPlay: "howToPlay",
    Settings: "settings",
    Goals: "goals",
    Decorate: "decorate",
    ChangeDecor: "changeDecor",
    ChangeLot: "changeLot",
    SendLot: "sendLot",
    SendNothing: "sendNothing",
    ResetRecords: "resetRecords",
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
    ClosePage: "closePage",
} as const;

export type ShopMenuAction = typeof ShopMenuAction[keyof typeof ShopMenuAction];

export const CustomerMood = {
    None: "none",
    Close: "close",
    Steep: "steep",
    LastChance: "lastChance",
    Happy: "happy",
    Sad: "sad",
    Stormed: "stormed",
} as const;

export type CustomerMood = typeof CustomerMood[keyof typeof CustomerMood];

export const DaylightSurface = {
    Room: "room",
    Sky: "sky",
    Light: "light",
    Lamp: "lamp",
} as const;

export type DaylightSurface = typeof DaylightSurface[keyof typeof DaylightSurface];

export const BoardSide = {
    Whole: "whole",
    Top: "top",
    Bottom: "bottom",
    Left: "left",
    Right: "right",
} as const;

export type BoardSide = typeof BoardSide[keyof typeof BoardSide];

export const LotRow = {
    Goods: "goods",
    Count: "count",
    Price: "price",
} as const;

export type LotRow = typeof LotRow[keyof typeof LotRow];

export const ShopHintKind = {
    Answers: "answers",
    SellerAnswers: "sellerAnswers",
    LookedAnswers: "lookedAnswers",
    OrderAnswers: "orderAnswers",
    CollectAnswers: "collectAnswers",
    AdviceAnswers: "adviceAnswers",
    ThankAnswers: "thankAnswers",
    Restock: "restock",
    DaySummary: "daySummary",
    Evening: "evening",
    Upgrades: "upgrades",
    Title: "title",
    TitleWithoutQuit: "titleWithoutQuit",
    Pause: "pause",
    HowToPlay: "howToPlay",
    Settings: "settings",
    ConfirmReset: "confirmReset",
    Goals: "goals",
    Decorate: "decorate",
    FairLetter: "fairLetter",
    FairLot: "fairLot",
    EmptyFairLot: "emptyFairLot",
    Auction: "auction",
    AuctionResult: "auctionResult",
    SellTip: "sellTip",
    AskLessTip: "askLessTip",
    AskMoreTip: "askMoreTip",
    AskTip: "askTip",
    LookTip: "lookTip",
    RefuseTip: "refuseTip",
    BuyTip: "buyTip",
    PauseTip: "pauseTip",
} as const;

export type ShopHintKind = typeof ShopHintKind[keyof typeof ShopHintKind];

export class Customer extends Component {
    public static readonly category = SHOP_CATEGORY;

    public mood: CustomerMood = CustomerMood.None;
    public moodMs = 0;
    public leaving = false;
}

export class ShopEmote extends Component {
    public static readonly category = SHOP_CATEGORY;
}

export class ShopEffect extends Component {
    public static readonly category = SHOP_CATEGORY;
}

export class Shopkeeper extends Component {
    public static readonly category = SHOP_CATEGORY;
}

export class ShopDoor extends Component {
    public static readonly category = SHOP_CATEGORY;
}

export class ShopDaylight extends Component {
    public static readonly category = SHOP_CATEGORY;

    public surface: DaylightSurface = DaylightSurface.Room;
}

export class ShopBoard extends Component {
    public static readonly category = SHOP_CATEGORY;

    public side: BoardSide = BoardSide.Whole;
    public picture: SpriteImage | undefined = undefined;
    public cornerPx: Int = 0;
}

export class ShelfItem extends Component {
    public static readonly category = SHOP_CATEGORY;

    public item = 0;
    public slot = 0;
}

export class ShopUpgradeDecor extends Component {
    public static readonly category = SHOP_CATEGORY;

    public upgrade = "";
}

export class ShopButton extends MenuButtonComponent {
    public static readonly category = SHOP_CATEGORY;

    public action: ShopAction = ShopAction.Refuse;
    public override cue: MenuCue = MenuCue.None;
}

export class ShopList extends Component {
    public static readonly category = SHOP_CATEGORY;

    public kind: ShopListKind = ShopListKind.Stock;
}

export class ShopUi extends Component {
    public static readonly category = SHOP_CATEGORY;

    public statusBar: Entity = NULL_ENTITY;
    public messageBar: Entity = NULL_ENTITY;
    public pauseButton: Entity = NULL_ENTITY;
    public day: Entity = NULL_ENTITY;
    public gold: Entity = NULL_ENTITY;
    public rent: Entity = NULL_ENTITY;
    public customer: Entity = NULL_ENTITY;
    public deed: Entity = NULL_ENTITY;
    public deedBar: Entity = NULL_ENTITY;
    public deedFill: Entity = NULL_ENTITY;
    public difficulty: Entity = NULL_ENTITY;
    public best: Entity = NULL_ENTITY;
    public message: Entity = NULL_ENTITY;
    public dialogue: Entity = NULL_ENTITY;
    public request: Entity = NULL_ENTITY;
    public patience: Entity = NULL_ENTITY;
    public note: Entity = NULL_ENTITY;
    public answersHint: Entity = NULL_ENTITY;
    public askStepper: Entity = NULL_ENTITY;
    public ask: Entity = NULL_ENTITY;
    public askLessButton: Entity = NULL_ENTITY;
    public askMoreButton: Entity = NULL_ENTITY;
    public sellButton: Entity = NULL_ENTITY;
    public askButton: Entity = NULL_ENTITY;
    public refuseButton: Entity = NULL_ENTITY;
    public lookButton: Entity = NULL_ENTITY;
    public inventory: Entity = NULL_ENTITY;
    public stock: Entity = NULL_ENTITY;
    public stockInfo: Entity = NULL_ENTITY;
    public buyButton: Entity = NULL_ENTITY;
    public today: Entity = NULL_ENTITY;
    public todayEvent: Entity = NULL_ENTITY;
    public todayNews: Entity = NULL_ENTITY;
    public coach: Entity = NULL_ENTITY;
    public coachText: Entity = NULL_ENTITY;
}

export class ShopDaySummary extends Component {
    public static readonly category = SHOP_CATEGORY;

    public panel: Entity = NULL_ENTITY;
    public title: Entity = NULL_ENTITY;
    public text: Entity = NULL_ENTITY;
    public tip: Entity = NULL_ENTITY;
    public button: Entity = NULL_ENTITY;
    public backButton: Entity = NULL_ENTITY;
    public fairButton: Entity = NULL_ENTITY;
    public buttons: Entity = NULL_ENTITY;
    public upgrades: Entity = NULL_ENTITY;
    public upgradesTitle: Entity = NULL_ENTITY;
    public owned: Entity = NULL_ENTITY;
    public feedback: Entity = NULL_ENTITY;
    public hint: Entity = NULL_ENTITY;
}

export class ShopUpgradeButton extends Component {
    public static readonly category = SHOP_CATEGORY;

    public slot = 0;
    public unaffordableForeground: TextColor = TextColor.DEFAULT;
    public focusedUnaffordableForeground: TextColor = TextColor.DEFAULT;
}

export class ShopSalePopup extends Component {
    public static readonly category = SHOP_CATEGORY;

    public great = false;
}

export class ShopMenuButton extends MenuButtonComponent {
    public static readonly category = SHOP_CATEGORY;

    public action: ShopMenuAction = ShopMenuAction.NewShop;
}

export class ShopTitle extends Component {
    public static readonly category = SHOP_CATEGORY;

    public menu: Entity = NULL_ENTITY;
    public difficulty: Entity = NULL_ENTITY;
    public difficultyTerms: Entity = NULL_ENTITY;
    public record: Entity = NULL_ENTITY;
}

export class ShopStepArrow extends Component {
    public static readonly category = SHOP_CATEGORY;

    public step = 1;
}

export class ShopSettingsNotice extends Component {
    public static readonly category = SHOP_CATEGORY;
}

export class ShopGoalsPage extends Component {
    public static readonly category = SHOP_CATEGORY;

    public title: Entity = NULL_ENTITY;
}

export class ShopGoalRow extends Component {
    public static readonly category = SHOP_CATEGORY;

    public slot = 0;
    public name: Entity = NULL_ENTITY;
    public description: Entity = NULL_ENTITY;
    public reward: Entity = NULL_ENTITY;
    public reachedForeground: TextColor = TextColor.DEFAULT;
    public openForeground: TextColor = TextColor.DEFAULT;
}

export class ShopDecoratePage extends Component {
    public static readonly category = SHOP_CATEGORY;

    public note: Entity = NULL_ENTITY;
}

export class ShopDecorButton extends Component {
    public static readonly category = SHOP_CATEGORY;

    public slot = 0;
    public step = 1;
    public names = false;
}

export class ShopDecorPiece extends Component {
    public static readonly category = SHOP_CATEGORY;

    public slot = "";
    public shownOption = "";
}

export class ShopFairLetter extends Component {
    public static readonly category = SHOP_CATEGORY;

    public title: Entity = NULL_ENTITY;
    public text: Entity = NULL_ENTITY;
    public days: Entity = NULL_ENTITY;
    public crowds: Entity = NULL_ENTITY;
}

export class ShopFairLotPage extends Component {
    public static readonly category = SHOP_CATEGORY;

    public title: Entity = NULL_ENTITY;
    public crowd: Entity = NULL_ENTITY;
    public choice: Entity = NULL_ENTITY;
    public goods: Entity = NULL_ENTITY;
    public count: Entity = NULL_ENTITY;
    public price: Entity = NULL_ENTITY;
    public prices: Entity = NULL_ENTITY;
    public risk: Entity = NULL_ENTITY;
    public empty: Entity = NULL_ENTITY;
    public send: Entity = NULL_ENTITY;
    public sendNothing: Entity = NULL_ENTITY;
    public hint: Entity = NULL_ENTITY;
}

export class ShopLotRow extends Component {
    public static readonly category = SHOP_CATEGORY;

    public row: LotRow = LotRow.Goods;
}

export class ShopLotPicture extends Component {
    public static readonly category = SHOP_CATEGORY;

    public slot = 0;
}

export class ShopAuctionPage extends Component {
    public static readonly category = SHOP_CATEGORY;

    public title: Entity = NULL_ENTITY;
    public goods: Entity = NULL_ENTITY;
    public lowest: Entity = NULL_ENTITY;
    public result: Entity = NULL_ENTITY;
    public hint: Entity = NULL_ENTITY;
}

export class ShopAuctionBid extends Component {
    public static readonly category = SHOP_CATEGORY;

    public slot = 0;
    public bidder: Entity = NULL_ENTITY;
    public gold: Entity = NULL_ENTITY;
}

export class ShopHowToPlay extends Component {
    public static readonly category = SHOP_CATEGORY;

    public title: Entity = NULL_ENTITY;
    public text: Entity = NULL_ENTITY;
    public controls: Entity = NULL_ENTITY;
    public actions: Entity = NULL_ENTITY;
    public buttons: Entity = NULL_ENTITY;
    public note: Entity = NULL_ENTITY;
    public page: Entity = NULL_ENTITY;
}

export class ShopHintText extends Component {
    public static readonly category = SHOP_CATEGORY;

    public hint: ShopHintKind = ShopHintKind.Title;
}

export class ShopTouchButton extends Component {
    public static readonly category = SHOP_CATEGORY;

    public paddingX: number | undefined = undefined;
    public paddingY: number | undefined = undefined;
    public applied = false;
}

export class ShopTouchGap extends Component {
    public static readonly category = SHOP_CATEGORY;

    public gap: number | undefined = undefined;
    public applied = false;
}

export class ShopTouchPlace extends Component {
    public static readonly category = SHOP_CATEGORY;

    public x = 0;
    public y = 0;
    public anchorX = 0;
    public anchorY = 0;
    public height = 1;
    public roomyRows = Number.MAX_SAFE_INTEGER;
    public applied = false;
}

export class ShopHintTooltip extends Component {
    public static readonly category = SHOP_CATEGORY;

    public hint: ShopHintKind = ShopHintKind.SellTip;
}
