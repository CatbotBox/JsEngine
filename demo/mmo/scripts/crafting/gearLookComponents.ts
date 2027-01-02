import {Component} from "@jsengine/engine/core";
import {MMO_CATEGORY} from "../land/groundComponents";

export const GearPlace = {
    Clothes: "Clothes",
    Shoes: "Shoes",
} as const;

export type GearPlace = typeof GearPlace[keyof typeof GearPlace];

export class GearLook extends Component {
    public static readonly category = MMO_CATEGORY;

    public place: GearPlace = GearPlace.Clothes;
}

export class WorkBarPart extends Component {
    public static readonly category = MMO_CATEGORY;

    public fromPercent = 0;
}
