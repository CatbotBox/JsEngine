import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {MMO_CATEGORY} from "../land/groundComponents";

const FIRST = 0;
const IN_THE_BAG = false;

export const BagCellPart = {
    Box: "Box",
    Picture: "Picture",
    Count: "Count",
} as const;

export type BagCellPart = typeof BagCellPart[keyof typeof BagCellPart];

export class BagCell extends Component {
    public static readonly category = MMO_CATEGORY;

    public part: BagCellPart = BagCellPart.Box;
    public isWorn = IN_THE_BAG;
    public place: Int = FIRST;
}

export const BagText = {
    Weight: "Weight",
    Name: "Name",
    About: "About",
} as const;

export type BagText = typeof BagText[keyof typeof BagText];

export class BagLine extends Component {
    public static readonly category = MMO_CATEGORY;

    public text: BagText = BagText.Name;
}

export const BagAction = {
    Use: "Use",
    Throw: "Throw",
    Job: "Job",
    Close: "Close",
} as const;

export type BagAction = typeof BagAction[keyof typeof BagAction];

export class BagButton extends Component {
    public static readonly category = MMO_CATEGORY;

    public action: BagAction = BagAction.Use;
}
