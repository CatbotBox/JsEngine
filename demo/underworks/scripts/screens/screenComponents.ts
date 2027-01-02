import {Component} from "@jsengine/engine/core";
import {UNDERWORKS_CATEGORY} from "../land/groundComponents";

export const GatheredPart = {
    Scrap: "Scrap",
    PipePieces: "PipePieces",
} as const;

export type GatheredPart = typeof GatheredPart[keyof typeof GatheredPart];

export class GatheredCount extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public part: GatheredPart = GatheredPart.Scrap;
}

export const PageText = {
    Name: "Name",
    Does: "Does",
    Branches: "Branches",
} as const;

export type PageText = typeof PageText[keyof typeof PageText];

export class JobPagePart extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public part: PageText = PageText.Name;
}
