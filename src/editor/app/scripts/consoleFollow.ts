import type {Entity} from "@jsengine/engine/core";
import type {UiList, UiListState, UiRect, UiScroll} from "@jsengine/engine/ui";
import {followsNewestEntry} from "../../model/consoleViewState";

export const FOLLOW_SLACK_UNITS = 0.5;

interface ShownBottom {
    readonly rowsHeight: number;
    readonly viewportHeight: number;
}

const NOT_LAID_OUT = 0;
const NO_SCROLL = 0;

export class ConsoleFollow {
    private readonly shownBottoms = new Map<Entity, ShownBottom>();

    public followAgain(): void {
        this.shownBottoms.clear();
    }

    public follow(list: Entity, component: Readonly<UiList>, scroll: Readonly<UiScroll>, rect: Readonly<UiRect>, state: UiListState): void {
        const rowsHeight = component.rowCount * component.rowHeight;
        const shown = this.shownBottoms.get(list);
        const following = shown === undefined || shown.viewportHeight <= NOT_LAID_OUT || followsNewestEntry(scroll.scrollY, shown.rowsHeight, shown.viewportHeight, FOLLOW_SLACK_UNITS);
        this.shownBottoms.set(list, {rowsHeight, viewportHeight: rect.height});
        const bottom = Math.max(NO_SCROLL, rowsHeight - rect.height);
        if (following && component.rowCount > 0 && scroll.scrollY < bottom) state.revealRow = component.rowCount - 1;
    }
}
