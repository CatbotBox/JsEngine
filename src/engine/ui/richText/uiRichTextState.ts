import {Component} from "../../core";
import type {Entity} from "../../core";
import type {RichTextFlow} from "./richTextFlow";

const NOTHING_PLACED = 0;

export class UiRichTextState extends Component {
    public flow: RichTextFlow | undefined;
    public placedFlow: RichTextFlow | undefined;
    public placedBreakCount = NOTHING_PLACED;
    public links: Entity[] = [];
    public pieces: Entity[] = [];
}
