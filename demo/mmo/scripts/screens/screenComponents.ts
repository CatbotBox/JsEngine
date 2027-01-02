import {Component} from "@jsengine/engine/core";
import {MMO_CATEGORY} from "../land/groundComponents";

export class GatheredCount extends Component {
    public static readonly category = MMO_CATEGORY;

    public item = "";
}

export const PageText = {
    Name: "Name",
    Does: "Does",
    Branches: "Branches",
} as const;

export type PageText = typeof PageText[keyof typeof PageText];

export class JobPagePart extends Component {
    public static readonly category = MMO_CATEGORY;

    public part: PageText = PageText.Name;
}
