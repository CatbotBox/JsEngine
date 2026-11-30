export const CANVAS_WIDTH_PX = 220;
export const CANVAS_HEIGHT_PX = 120;
export const CANVAS_PIXEL_RATIO = 2;

export type FakeListener = (event: FakeEvent) => void;

export interface FakeEventFields {
    readonly pointerId?: number;
    readonly button?: number;
    readonly clientX?: number;
    readonly clientY?: number;
    readonly shiftKey?: boolean;
    readonly key?: string;
}

export interface FakeEvent extends FakeEventFields {
    prevented: boolean;

    preventDefault(): void;

    stopPropagation(): void;
}

export interface FakeElement {
    readonly tagName: string;
    className: string;
    title: string;
    textContent: string | null;
    hidden: boolean;
    tabIndex: number;
    type: string;
    width: number;
    height: number;
    readonly clientWidth: number;
    readonly clientHeight: number;
    readonly offsetWidth: number;
    readonly isConnected: boolean;
    readonly children: FakeElement[];
    readonly attributes: Map<string, string>;
    readonly listeners: Map<string, FakeListener>;
    readonly captured: Set<number>;
    focused: number;
}

export interface FakeDocument {
    readonly document: Document;
    readonly elements: FakeElement[];
}

const PRIMARY_BUTTON = 0;
const NO_SIZE_PX = 0;

function fakeContext(): CanvasRenderingContext2D {
    return new Proxy({}, {get: () => () => undefined, set: () => true}) as CanvasRenderingContext2D;
}

export function fakeDocument(): FakeDocument {
    const elements: FakeElement[] = [];
    const document = {
        defaultView: {devicePixelRatio: CANVAS_PIXEL_RATIO},
        createElement: (tagName: string): FakeElement => {
            const canvas = tagName === "canvas";
            const element: FakeElement & Record<string, unknown> = {
                tagName,
                className: "",
                title: "",
                textContent: null,
                hidden: false,
                tabIndex: 0,
                type: "",
                width: 0,
                height: 0,
                clientWidth: canvas ? CANVAS_WIDTH_PX : NO_SIZE_PX,
                clientHeight: canvas ? CANVAS_HEIGHT_PX : NO_SIZE_PX,
                offsetWidth: canvas ? CANVAS_WIDTH_PX : NO_SIZE_PX,
                isConnected: false,
                children: [],
                attributes: new Map(),
                listeners: new Map(),
                captured: new Set(),
                focused: 0,
                ownerDocument: document,
                append: (...children: FakeElement[]) => void element.children.push(...children),
                setAttribute: (name: string, value: string) => void element.attributes.set(name, value),
                getAttribute: (name: string) => element.attributes.get(name) ?? null,
                addEventListener: (type: string, listener: FakeListener) => void element.listeners.set(type, listener),
                getBoundingClientRect: () => ({left: 0, top: 0, width: element.clientWidth, height: element.clientHeight}),
                getContext: () => fakeContext(),
                focus: () => void element.focused++,
                setPointerCapture: (pointerId: number) => void element.captured.add(pointerId),
                hasPointerCapture: (pointerId: number) => element.captured.has(pointerId),
                releasePointerCapture: (pointerId: number) => void element.captured.delete(pointerId),
            };
            elements.push(element);
            return element;
        },
    };
    return {document: document as unknown as Document, elements};
}

export function eventOf(fields: FakeEventFields): FakeEvent {
    const event: FakeEvent = {button: PRIMARY_BUTTON, ...fields, prevented: false, preventDefault: () => event.prevented = true, stopPropagation: () => undefined};
    return event;
}

export function dispatch(element: FakeElement, type: string, fields: FakeEventFields = {}): FakeEvent {
    const event = eventOf(fields);
    element.listeners.get(type)?.(event);
    return event;
}

export function elementWith(elements: readonly FakeElement[], attribute: string, value: string): FakeElement | undefined {
    return elements.find(element => element.attributes.get(attribute) === value);
}

export function elementOfClass(elements: readonly FakeElement[], className: string): FakeElement | undefined {
    return elements.find(element => element.className === className);
}
