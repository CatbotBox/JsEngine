import {NO_PREVIOUS_NODE} from "../layout/flexAxis";
import {DEFAULT_FLEX_CONTAINER, DEFAULT_FLEX_SIZE, FLEX_ARRANGE_CHANGE, FLEX_MEASURE_CHANGE, FLEX_NO_CHANGE, FLEX_PLACE_CHANGE} from "../layout/flexLayout";
import type {FlexLayoutTree} from "../layout/flexLayout";
import {borderInsetOf} from "../layout/flexStyle";
import type {FlexFormattedText} from "../layout/flexStyle";

type LayoutInput = number | string | boolean | FlexFormattedText;

const ABSENT = false;
const PRESENT = true;
const NO_TEXT = "";
const NO_UNITS = 0;
const FORGOTTEN = Number.NaN;

const DIRECTION = 0;
const PADDING_LEFT = 1;
const PADDING_TOP = 2;
const PADDING_RIGHT = 3;
const PADDING_BOTTOM = 4;
const GAP = 5;
const JUSTIFY = 6;
const ALIGN = 7;
const CLIP = 8;
const SIZE_PRESENT = 9;
const WIDTH_MODE = 10;
const HEIGHT_MODE = 11;
const WIDTH = 12;
const HEIGHT = 13;
const MIN_WIDTH = 14;
const MAX_WIDTH = 15;
const MIN_HEIGHT = 16;
const MAX_HEIGHT = 17;
const OFFSET_PRESENT = 18;
const TEXT_PRESENT = 19;
const TEXT = 20;
const WRAP = 21;
const LEADING_COLUMNS = 22;
const TRAILING_COLUMNS = 23;
const FIELD_PRESENT = 24;
const FIELD_TEXT = 25;
const PLACEHOLDER = 26;
const IMAGE_PRESENT = 27;
const IMAGE_WIDTH = 28;
const IMAGE_HEIGHT = 29;
const SCROLL_PRESENT = 30;
const HORIZONTAL_SCROLL = 31;
const VERTICAL_SCROLL = 32;
const SCROLLBAR = 33;
const BORDER_INSET = 34;
const RELATIVE_SCALE = 35;
const OFFSET_X = 36;
const OFFSET_Y = 37;
const ANCHOR_X = 38;
const ANCHOR_Y = 39;
const SCROLL_X = 40;
const SCROLL_Y = 41;
const STRIDE = 42;

export class UiLayoutInputs {
    private _values: LayoutInput[] = [];
    private _changed = false;

    public changeOf(tree: FlexLayoutTree, node: number): number {
        const base = node * STRIDE;
        this._changed = false;
        this.putMeasured(tree, node, base);
        let change = this._changed ? FLEX_MEASURE_CHANGE : FLEX_NO_CHANGE;
        this._changed = false;
        const offset = tree.offsets[node];
        this.put(base + OFFSET_X, offset?.x ?? NO_UNITS);
        this.put(base + OFFSET_Y, offset?.y ?? NO_UNITS);
        this.put(base + ANCHOR_X, offset?.anchorX ?? NO_UNITS);
        this.put(base + ANCHOR_Y, offset?.anchorY ?? NO_UNITS);
        if (this._changed) change |= FLEX_PLACE_CHANGE;
        this._changed = false;
        const scroll = tree.scrolls[node];
        this.putScrollOffsets(base, scroll?.scrollX ?? NO_UNITS, scroll?.scrollY ?? NO_UNITS);
        if (this._changed) change |= FLEX_ARRANGE_CHANGE;
        return change;
    }

    public storeScrollOffsets(node: number, scrollX: number, scrollY: number): void {
        this.putScrollOffsets(node * STRIDE, scrollX, scrollY);
    }

    public remap(previousNodeOf: Int32Array, count: number): void {
        const previous = this._values, values: LayoutInput[] = new Array(count * STRIDE);
        for (let node = 0; node < count; node++) {
            const from = previousNodeOf[node], base = node * STRIDE;
            if (from === NO_PREVIOUS_NODE) {
                values.fill(FORGOTTEN, base, base + STRIDE);
                continue;
            }
            for (let field = 0; field < STRIDE; field++) values[base + field] = previous[from * STRIDE + field];
        }
        this._values = values;
    }

    private putMeasured(tree: FlexLayoutTree, node: number, base: number): void {
        const container = tree.containers[node] ?? DEFAULT_FLEX_CONTAINER;
        this.put(base + DIRECTION, container.direction);
        this.put(base + PADDING_LEFT, container.paddingLeft);
        this.put(base + PADDING_TOP, container.paddingTop);
        this.put(base + PADDING_RIGHT, container.paddingRight);
        this.put(base + PADDING_BOTTOM, container.paddingBottom);
        this.put(base + GAP, container.gap);
        this.put(base + JUSTIFY, container.justify);
        this.put(base + ALIGN, container.align);
        this.put(base + CLIP, container.clip);
        const sizeOrNone = tree.sizes[node], size = sizeOrNone ?? DEFAULT_FLEX_SIZE;
        this.put(base + SIZE_PRESENT, sizeOrNone === undefined ? ABSENT : PRESENT);
        this.put(base + WIDTH_MODE, size.widthMode);
        this.put(base + HEIGHT_MODE, size.heightMode);
        this.put(base + WIDTH, size.width);
        this.put(base + HEIGHT, size.height);
        this.put(base + MIN_WIDTH, size.minWidth);
        this.put(base + MAX_WIDTH, size.maxWidth);
        this.put(base + MIN_HEIGHT, size.minHeight);
        this.put(base + MAX_HEIGHT, size.maxHeight);
        this.put(base + OFFSET_PRESENT, tree.offsets[node] === undefined ? ABSENT : PRESENT);
        const text = tree.texts[node];
        this.put(base + TEXT_PRESENT, text === undefined ? ABSENT : PRESENT);
        this.put(base + TEXT, text?.formatted ?? text?.text ?? NO_TEXT);
        this.put(base + WRAP, text?.wrap ?? NO_TEXT);
        this.put(base + LEADING_COLUMNS, text?.leadingColumns ?? NO_UNITS);
        this.put(base + TRAILING_COLUMNS, text?.trailingColumns ?? NO_UNITS);
        const field = tree.fields[node];
        this.put(base + FIELD_PRESENT, field === undefined ? ABSENT : PRESENT);
        this.put(base + FIELD_TEXT, field?.text ?? NO_TEXT);
        this.put(base + PLACEHOLDER, field?.placeholder ?? NO_TEXT);
        const image = tree.images[node]?.image;
        this.put(base + IMAGE_PRESENT, image === undefined ? ABSENT : PRESENT);
        this.put(base + IMAGE_WIDTH, image?.widthUnits ?? NO_UNITS);
        this.put(base + IMAGE_HEIGHT, image?.heightUnits ?? NO_UNITS);
        const scroll = tree.scrolls[node];
        this.put(base + SCROLL_PRESENT, scroll === undefined ? ABSENT : PRESENT);
        this.put(base + HORIZONTAL_SCROLL, scroll?.horizontalScrollEnabled ?? ABSENT);
        this.put(base + VERTICAL_SCROLL, scroll?.verticalScrollEnabled ?? ABSENT);
        this.put(base + SCROLLBAR, scroll?.scrollbar ?? NO_TEXT);
        this.put(base + BORDER_INSET, borderInsetOf(tree.boxes[node]));
        this.put(base + RELATIVE_SCALE, tree.relativeScales[node]);
    }

    private putScrollOffsets(base: number, scrollX: number, scrollY: number): void {
        this.put(base + SCROLL_X, scrollX);
        this.put(base + SCROLL_Y, scrollY);
    }

    private put(index: number, value: LayoutInput): void {
        if (this._values[index] === value) return;
        this._values[index] = value;
        this._changed = true;
    }
}
