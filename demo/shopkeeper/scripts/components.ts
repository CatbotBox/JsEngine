import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";

const SHOP_CATEGORY = "Shop";
const NO_ITEM = -1;

export const ShopAction = {
    AcceptOffer: "acceptOffer",
    CounterOffer: "counterOffer",
    Refuse: "refuse",
    BuyStock: "buyStock",
    NextDay: "nextDay",
} as const;

export type ShopAction = typeof ShopAction[keyof typeof ShopAction];

export const ShopListKind = {
    Shelves: "shelves",
    Supplier: "supplier",
} as const;

export type ShopListKind = typeof ShopListKind[keyof typeof ShopListKind];

export class Customer extends Component {
    public static readonly category = SHOP_CATEGORY;

    public item = NO_ITEM;
    public offer = 0;
    public highestPrice = 0;
    public leaving = false;
}

export class ShopButton extends Component {
    public static readonly category = SHOP_CATEGORY;

    public action: ShopAction = ShopAction.Refuse;
}

export class ShopList extends Component {
    public static readonly category = SHOP_CATEGORY;

    public kind: ShopListKind = ShopListKind.Shelves;
}

export class ShopUi extends Component {
    public static readonly category = SHOP_CATEGORY;

    public status: Entity = NULL_ENTITY;
    public message: Entity = NULL_ENTITY;
    public dialogue: Entity = NULL_ENTITY;
    public request: Entity = NULL_ENTITY;
    public counterOffer: Entity = NULL_ENTITY;
    public acceptButton: Entity = NULL_ENTITY;
    public counterButton: Entity = NULL_ENTITY;
    public supplier: Entity = NULL_ENTITY;
}

export class ShopDaySummary extends Component {
    public static readonly category = SHOP_CATEGORY;

    public text: Entity = NULL_ENTITY;
}
