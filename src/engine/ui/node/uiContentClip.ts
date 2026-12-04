import type {UiContentBox} from "./uiContentBox";
import type {UiDrawList} from "./uiDrawList";
import type {UiRect} from "./uiRect";

export class UiNodeArea {
    public x = 0;
    public y = 0;
    public width = 0;
    public height = 0;
    public clipLeft = 0;
    public clipTop = 0;
    public clipRight = 0;
    public clipBottom = 0;

    public copyFrom(rect: Readonly<UiRect>): this {
        this.x = rect.x;
        this.y = rect.y;
        this.width = rect.width;
        this.height = rect.height;
        this.clipLeft = rect.clipLeft;
        this.clipTop = rect.clipTop;
        this.clipRight = rect.clipRight;
        this.clipBottom = rect.clipBottom;
        return this;
    }
}

export function nodeAreaAt(areas: UiNodeArea[], node: number): UiNodeArea {
    while (areas.length <= node) areas.push(new UiNodeArea());
    return areas[node];
}

export function clipToNode(list: UiDrawList, node: Readonly<UiNodeArea>): void {
    list.clipTo(node.clipLeft, node.clipTop, node.clipRight, node.clipBottom);
}

export function clipToContent(list: UiDrawList, node: Readonly<UiNodeArea>, content: UiContentBox): void {
    list.clipTo(Math.max(node.clipLeft, content.left), Math.max(node.clipTop, content.top), Math.min(node.clipRight, content.left + content.width), Math.min(node.clipBottom, content.top + content.height));
}
