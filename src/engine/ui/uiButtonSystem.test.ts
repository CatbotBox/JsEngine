import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {EntityQuery, World} from "../core";
import type {Component, Entity, EntityManager} from "../core";
import {TextColor} from "../rendering/textColor";
import {UiBox} from "./uiBox";
import {UiButton} from "./uiButton";
import {UiButtonSystem} from "./uiButtonSystem";
import {UiButtonStyle} from "./uiButtonStyle";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";

const OVERRIDE_PADDING_X = 3;
const THEME_PADDING_Y = 2;
const THEME_CORNER_RADIUS = 1;

function label(text: string): UiText {
    return Object.assign(new UiText(), {text});
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function themeWith(style: Partial<UiButtonStyle>): UiTheme {
    const theme = new UiTheme();
    Object.assign(theme.button, style);
    return theme;
}

describe("UiButtonSystem", () => {
    let world: World;
    let entityManager: EntityManager;

    function button(text: string, overrides: Partial<UiButton> = {}): Entity {
        return entityManager.createEntity(text, [Object.assign(new UiButton(), overrides), label(text)]);
    }

    function boxOf(entity: Entity): UiBox {
        return component(entityManager, entity, UiBox);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiButtonSystem);
        entityManager = world.entityManager;
    });

    test("the theme's button style becomes the button's box, label colour and padding", () => {
        world.resources.insert(themeWith({foreground: TextColor.BRIGHT_CYAN, hoveredBackground: TextColor.RED, border: "double", cornerRadius: THEME_CORNER_RADIUS, paddingY: THEME_PADDING_Y}));
        const ok = button("ok");
        world.step();
        const box = boxOf(ok), layout = component(entityManager, ok, UiLayout), text = component(entityManager, ok, UiText);
        expect([box.hoveredBackground, box.border, box.cornerRadius, text.foreground]).toEqual([TextColor.RED, "double", THEME_CORNER_RADIUS, TextColor.BRIGHT_CYAN]);
        expect([layout.paddingLeft, layout.paddingRight, layout.paddingTop, layout.paddingBottom]).toEqual([builtInUiTheme().button.paddingX, builtInUiTheme().button.paddingX, THEME_PADDING_Y, THEME_PADDING_Y]);
        expect(text.text).toBe("ok");
    });

    test("a button's own colours, border and units win over the theme, and inherited fields keep the theme's", () => {
        world.resources.insert(themeWith({background: TextColor.BLUE, pressedBackground: TextColor.GREEN}));
        const ok = button("ok", {background: TextColor.YELLOW, border: "none", paddingX: OVERRIDE_PADDING_X});
        world.step();
        const box = boxOf(ok), layout = component(entityManager, ok, UiLayout);
        expect([box.background, box.pressedBackground, box.border]).toEqual([TextColor.YELLOW, TextColor.GREEN, "none"]);
        expect([layout.paddingLeft, layout.paddingRight]).toEqual([OVERRIDE_PADDING_X, OVERRIDE_PADDING_X]);
    });

    test("without a theme resource buttons take the built-in defaults", () => {
        const ok = button("ok");
        world.step();
        const box = boxOf(ok), defaults = builtInUiTheme().button;
        expect([box.background, box.hoveredBackground, box.pressedBackground, box.focusedBackground, box.border, box.focusedBorderColor])
            .toEqual([defaults.background, defaults.hoveredBackground, defaults.pressedBackground, defaults.focusedBackground, defaults.border, defaults.focusedBorderColor]);
        expect(component(entityManager, ok, UiLayout).paddingLeft).toBe(defaults.paddingX);
    });

    test("a disabled button's label takes the disabled foreground, its own before the theme's, and enabling restores the label colour", () => {
        world.resources.insert(themeWith({foreground: TextColor.BRIGHT_CYAN, disabledForeground: TextColor.BLUE}));
        const themed = button("themed"), own = button("own", {disabledForeground: TextColor.RED});
        world.step();
        const foregrounds = () => [themed, own].map(entity => component(entityManager, entity, UiText).foreground);
        expect(foregrounds()).toEqual([TextColor.BRIGHT_CYAN, TextColor.BRIGHT_CYAN]);
        for (const entity of [themed, own]) component(entityManager, entity, UiInteractable).disabled = true;
        world.step();
        expect(foregrounds()).toEqual([TextColor.BLUE, TextColor.RED]);
        for (const entity of [themed, own]) component(entityManager, entity, UiInteractable).disabled = false;
        world.step();
        expect(foregrounds()).toEqual([TextColor.BRIGHT_CYAN, TextColor.BRIGHT_CYAN]);
    });

    test("a default disabled foreground leaves a disabled button's label as it is", () => {
        world.resources.insert(themeWith({foreground: TextColor.BRIGHT_CYAN, disabledForeground: TextColor.DEFAULT}));
        const ok = button("ok");
        component(entityManager, ok, UiInteractable).disabled = true;
        world.step();
        expect(component(entityManager, ok, UiText).foreground).toBe(TextColor.BRIGHT_CYAN);
    });

    test("editing the theme in place or replacing it restyles every button on the next frame", () => {
        const theme = world.resources.insert(new UiTheme());
        const first = button("first"), second = button("second", {hoveredBackground: TextColor.YELLOW});
        world.step();
        theme.button.hoveredBackground = TextColor.RED;
        world.step();
        expect([boxOf(first).hoveredBackground, boxOf(second).hoveredBackground]).toEqual([TextColor.RED, TextColor.YELLOW]);
        world.resources.insert(themeWith({hoveredBackground: TextColor.GREEN, border: "thick"}));
        world.step();
        expect([boxOf(first).hoveredBackground, boxOf(second).border]).toEqual([TextColor.GREEN, "thick"]);
    });

    test("changing a button's override or adding a button later styles it on the next frame", () => {
        const first = button("first");
        world.step();
        component(entityManager, first, UiButton).background = TextColor.MAGENTA;
        const later = button("later", {border: "double"});
        world.step();
        expect([boxOf(first).background, boxOf(later).border]).toEqual([TextColor.MAGENTA, "double"]);
    });

    test("frames where neither the theme nor any button changed write nothing", () => {
        world.resources.insert(new UiTheme());
        button("first");
        button("second");
        world.step();
        world.step();
        const settled = world.changeStamps.current;
        world.step();
        const derived = new EntityQuery(world, [UiBox]);
        expect(derived.stream({optional: {box: UiBox, text: UiText, layout: UiLayout}}, {filterLastUpdated: settled}).hasAny()).toBe(false);
    });
});
