import type {UiRect} from "@jsengine/engine/ui";

type Span = Pick<UiRect, "y" | "height">;

export function screensAwayOf(view: Span, {y, height}: Span): number {
    const below = y - (view.y + view.height), above = view.y - (y + height);
    return view.height === 0 ? Infinity : Math.max(0, below, above) / view.height;
}

export function shownPartOf(view: Span, {y, height}: Span): number {
    const shown = Math.min(view.y + view.height, y + height) - Math.max(view.y, y);
    return height === 0 ? 0 : Math.max(0, shown) / height;
}
