import {describe, expect, test} from "../../engine/testing/harness";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {ANIMATION_CLIP_CHOICE_HOOK} from "../project/editorUiHooks";
import {FIRST_CLIP_LABEL, MISSING_CLIP_SUFFIX} from "../model/animationClipChoices";
import {MIXED_OPTION_VALUE, MIXED_VALUE_TEXT} from "./fieldEditorBase";
import type {FieldEditor, FieldEditorContext, FieldEditorServices} from "./fieldEditorBase";
import {createFieldEditor} from "./fieldEditors";
import {FieldDrawerRegistry} from "./fieldDrawers";

const COIN_PATH = "sprites/coin.spriteanim.json";
const HERO_PATH = "sprites/hero.spriteanim.json";
const COIN_CLIPS = ["spin", "idle", "flash"];
const HERO_CLIPS = ["walk", "jump"];
const CLIP_FIELD = {key: "clip", kind: "string", nullable: false, typeName: "AnimationClip"} as const;
const SELECT_TAG = "SELECT";
const INPUT_TAG = "INPUT";
const OPTION_TAG = "OPTION";

type Listener = () => void;

class FakeDocument {
    public activeElement: FakeElement | null = null;

    public createElement(tag: string): FakeElement {
        return new FakeElement(tag.toUpperCase(), this);
    }
}

class FakeElement {
    public className = "";
    public textContent: string | null = null;
    public type = "";
    public spellcheck = true;
    public placeholder = "";
    public disabled = false;
    public parent: FakeElement | undefined;
    public readonly children: FakeElement[] = [];
    public readonly attributes = new Map<string, string>();
    public readonly dataset: Record<string, string> = {};
    public readonly classes = new Set<string>();
    public readonly classList = {
        add: (name: string) => void this.classes.add(name),
        remove: (name: string) => void this.classes.delete(name),
        toggle: (name: string, force?: boolean) => {
            const on = force ?? !this.classes.has(name);
            if (on) this.classes.add(name);
            else this.classes.delete(name);
            return on;
        },
    };
    private readonly listeners = new Map<string, Listener[]>();
    private storedValue = "";

    public constructor(public readonly tagName: string, public readonly ownerDocument: FakeDocument) {
    }

    public get options(): FakeElement[] {
        return this.children.filter(child => child.tagName === OPTION_TAG);
    }

    public get value(): string {
        return this.storedValue;
    }

    public set value(value: string) {
        if (this.tagName !== SELECT_TAG) {
            this.storedValue = value;
            return;
        }
        this.storedValue = this.options.some(option => option.value === value) ? value : "";
    }

    public setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }

    public addEventListener(type: string, listener: Listener): void {
        this.listeners.set(type, [...this.listeners.get(type) ?? [], listener]);
    }

    public dispatch(type: string): void {
        for (const listener of this.listeners.get(type) ?? []) listener();
    }

    public append(...children: FakeElement[]): void {
        for (const child of children) {
            child.remove();
            child.parent = this;
            this.children.push(child);
        }
    }

    public prepend(child: FakeElement): void {
        child.remove();
        child.parent = this;
        this.children.unshift(child);
    }

    public replaceChildren(...children: FakeElement[]): void {
        for (const child of this.children.splice(0)) child.parent = undefined;
        this.append(...children);
        if (this.tagName === SELECT_TAG) this.storedValue = this.options[0]?.value ?? "";
    }

    public remove(): void {
        const parent = this.parent;
        if (parent === undefined) return;
        parent.children.splice(parent.children.indexOf(this), 1);
        this.parent = undefined;
    }

    public contains(other: FakeElement | null): boolean {
        return other === this || this.children.some(child => child.contains(other));
    }
}

interface DrawerFixture {
    readonly editor: FieldEditor;
    readonly element: FakeElement;
    readonly document: FakeDocument;
    readonly commits: (readonly SceneJsonValue[])[];
    readonly requested: string[];

    setSiblings(siblings: readonly EditorFieldValue[]): void;
}

interface FixtureOptions {
    siblings?: readonly EditorFieldValue[];
    clipNames?: (path: string) => Promise<readonly string[] | undefined>;
}

function namesOf(path: string): Promise<readonly string[] | undefined> {
    if (path === COIN_PATH) return Promise.resolve(COIN_CLIPS);
    if (path === HERO_PATH) return Promise.resolve(HERO_CLIPS);
    return Promise.resolve(undefined);
}

function drawer(options: FixtureOptions): DrawerFixture {
    const document = new FakeDocument();
    const commits: (readonly SceneJsonValue[])[] = [];
    const requested: string[] = [];
    const clipNames = options.clipNames ?? namesOf;
    let siblings = options.siblings;
    const services = {
        isReadOnly: () => false,
        endGesture: () => undefined,
        reportInvalid: () => undefined,
        animationClipNames: (path: string) => {
            requested.push(path);
            return clipNames(path);
        },
    } as unknown as FieldEditorServices;
    const context: FieldEditorContext = {
        typeName: "SpriteAnimator",
        field: CLIP_FIELD,
        entities: [],
        label: document.createElement("span") as unknown as HTMLElement,
        services,
        commit: async (_before, after) => {
            commits.push(after);
            return after;
        },
        ...(siblings === undefined ? {} : {siblingValues: (key: string) => key === "animation" ? siblings : undefined}),
    };
    const editor = createFieldEditor(document as unknown as Document, context, new FieldDrawerRegistry());
    return {editor, element: editor.element as unknown as FakeElement, document, commits, requested, setSiblings: values => siblings = values};
}

function settle(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}

function control(fixture: DrawerFixture): FakeElement {
    expect(fixture.element.children.length).toBe(1);
    return fixture.element.children[0];
}

function optionsOf(select: FakeElement): {value: string, label: string | null}[] {
    return select.options.map(option => ({value: option.value, label: option.textContent}));
}

function deferred(): {promise: Promise<readonly string[] | undefined>, resolve: (names: readonly string[] | undefined) => void} {
    let resolve: (names: readonly string[] | undefined) => void = () => undefined;
    const promise = new Promise<readonly string[] | undefined>(done => resolve = done);
    return {promise, resolve};
}

describe("animation clip field editor", () => {
    test("lists First clip, then the clip names in file order, and selects the current clip", async () => {
        const fixture = drawer({siblings: [{path: COIN_PATH}]});
        fixture.editor.show(["idle"]);
        await settle();
        const select = control(fixture);
        expect(select.tagName).toBe(SELECT_TAG);
        expect(select.attributes.get(ANIMATION_CLIP_CHOICE_HOOK)).toBe("SpriteAnimator");
        expect(optionsOf(select)).toEqual([
            {value: "", label: FIRST_CLIP_LABEL},
            {value: "spin", label: "spin"},
            {value: "idle", label: "idle"},
            {value: "flash", label: "flash"},
        ]);
        expect(select.value).toBe("idle");
        expect(fixture.requested).toEqual([COIN_PATH]);
        fixture.editor.show([""]);
        await settle();
        expect(control(fixture).value).toBe("");
    });

    test("a clip the file does not have is kept as a missing option", async () => {
        const fixture = drawer({siblings: [{path: COIN_PATH}]});
        fixture.editor.show(["dance"]);
        await settle();
        const select = control(fixture);
        expect(optionsOf(select).at(-1)).toEqual({value: "dance", label: `dance${MISSING_CLIP_SUFFIX}`});
        expect(select.value).toBe("dance");
    });

    test("mixed clips over one animation file show the mixed option", async () => {
        const fixture = drawer({siblings: [{path: COIN_PATH}, {path: COIN_PATH}]});
        fixture.editor.show(["spin", "idle"]);
        await settle();
        const select = control(fixture);
        expect(select.options[0].value).toBe(MIXED_OPTION_VALUE);
        expect(select.options[0].textContent).toBe(MIXED_VALUE_TEXT);
        expect(select.value).toBe(MIXED_OPTION_VALUE);
    });

    test("choosing a clip commits it for every entity", async () => {
        const fixture = drawer({siblings: [{path: COIN_PATH}, {path: COIN_PATH}]});
        fixture.editor.show(["spin", "idle"]);
        await settle();
        const select = control(fixture);
        select.dispatch("change");
        await settle();
        expect(fixture.commits).toEqual([]);
        select.value = "flash";
        select.dispatch("change");
        await settle();
        expect(fixture.commits).toEqual([["flash", "flash"]]);
    });

    test("falls back to a text input without siblings, with differing or no animation paths, or when the names do not load", async () => {
        const cases: FixtureOptions[] = [
            {},
            {siblings: [{path: COIN_PATH}, {path: HERO_PATH}]},
            {siblings: [null]},
            {siblings: [{path: "sprites/broken.spriteanim.json"}]},
        ];
        for (const options of cases) {
            const fixture = drawer(options);
            fixture.editor.show(["spin"]);
            await settle();
            const input = control(fixture);
            expect(input.tagName).toBe(INPUT_TAG);
            expect(input.value).toBe("spin");
        }
        const typed = drawer({});
        typed.editor.show(["spin"]);
        const input = control(typed);
        input.value = "custom";
        input.dispatch("change");
        await settle();
        expect(typed.commits.at(-1)).toEqual(["custom"]);
    });

    test("re-renders when the names arrive, and never shows the names of a path no longer shown", async () => {
        const pending = new Map([[COIN_PATH, deferred()], [HERO_PATH, deferred()]]);
        const fixture = drawer({siblings: [{path: COIN_PATH}], clipNames: path => pending.get(path)!.promise});
        fixture.editor.show(["walk"]);
        expect(control(fixture).tagName).toBe(INPUT_TAG);
        fixture.setSiblings([{path: HERO_PATH}]);
        fixture.editor.show(["walk"]);
        pending.get(COIN_PATH)!.resolve(COIN_CLIPS);
        await settle();
        expect(control(fixture).tagName).toBe(INPUT_TAG);
        pending.get(HERO_PATH)!.resolve(HERO_CLIPS);
        await settle();
        const select = control(fixture);
        expect(select.tagName).toBe(SELECT_TAG);
        expect(optionsOf(select).map(option => option.value)).toEqual(["", ...HERO_CLIPS]);
        expect(select.value).toBe("walk");
    });

    test("names that arrive while the field has focus wait for the next show", async () => {
        const fixture = drawer({siblings: [{path: COIN_PATH}]});
        fixture.editor.show(["spin"]);
        const input = control(fixture);
        fixture.document.activeElement = input;
        await settle();
        expect(control(fixture)).toBe(input);
        fixture.document.activeElement = null;
        fixture.editor.show(["spin"]);
        await settle();
        expect(control(fixture).tagName).toBe(SELECT_TAG);
    });
});
