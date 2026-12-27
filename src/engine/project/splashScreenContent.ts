import type {Component, Entity, World} from "../core";
import {Color} from "../rendering/color";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {SPRITE_IMAGE_ASSET_TYPE} from "../rendering/2d/spriteImageAssetType";
import {Camera} from "../rendering/camera";
import {TextColor} from "../rendering/textColor";
import type {ScenePreload} from "../scene/sceneManager";
import type {SceneAssetLoader} from "../scene/sceneAssets";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {imageHeightUnits, imageWidthUnits} from "../ui/layout/imageUnits";
import {UiBox} from "../ui/node/uiBox";
import {UiImage} from "../ui/node/uiImage";
import {UiLayout} from "../ui/node/uiLayout";
import {UiSize} from "../ui/node/uiSize";
import {UiText} from "../ui/node/uiText";
import {ENGINE_MARK_COLORS, ENGINE_MARK_ROWS} from "./engineMark";
import {showsEngineCredit} from "./projectSplash";
import type {ProjectSplash} from "./projectSplash";
import {errorText} from "../debugging/errorText";

export const SPLASH_SCREEN_TYPE_NAMES: readonly string[] = ["Camera", "ScreenSize", "UiLayout", "UiSize", "UiBox", "UiText", "UiImage", "Parent", "Children"];
export const ENGINE_CREDIT_TEXT = "Made with JsEngine";

export interface SplashScreenContent {
    readonly image?: SpriteImage;
    readonly text?: string;
}

const BACKGROUND_RGB = Color.hex("#0b0f1c");
const TEXT_RGB = Color.hex("#e6f9ff");
const CONTENT_GAP_ROWS = 1;
const IMAGE_MAX_COLUMNS = 60;
const IMAGE_MAX_ROWS = 18;
const NATURAL_SCALE = 1;

function engineMarkImage(): SpriteImage {
    return SpriteImage.fromPattern(ENGINE_MARK_ROWS, ENGINE_MARK_COLORS);
}

async function loadedImage(path: string, assets: SceneAssetLoader, preload: ScenePreload): Promise<SpriteImage> {
    try {
        const sidecars = SPRITE_IMAGE_ASSET_TYPE.sidecarFiles?.(path).filter(sidecar => assets.loadOptions.files.exists(sidecar)) ?? [];
        await preload([...sidecars, path]);
        return SPRITE_IMAGE_ASSET_TYPE.load(path, assets);
    } catch (error) {
        throw new Error(`could not load the splash image "${path}": ${errorText(error)}`);
    }
}

export async function loadSplashScreenContent(splash: ProjectSplash, assets: SceneAssetLoader, preload: ScenePreload): Promise<SplashScreenContent> {
    if (showsEngineCredit(splash)) return {image: engineMarkImage(), text: ENGINE_CREDIT_TEXT};
    return {
        ...(splash.image === undefined ? {} : {image: await loadedImage(splash.image, assets, preload)}),
        ...(splash.text === undefined ? {} : {text: splash.text}),
    };
}

function imageComponents(image: SpriteImage): Component[] {
    const widthUnits = imageWidthUnits(image.widthUnits), heightUnits = imageHeightUnits(image.heightUnits);
    const scale = Math.min(NATURAL_SCALE, IMAGE_MAX_COLUMNS / widthUnits, IMAGE_MAX_ROWS / heightUnits);
    if (scale === NATURAL_SCALE) return [Object.assign(new UiImage(), {image})];
    const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: widthUnits * scale, height: heightUnits * scale});
    return [Object.assign(new UiImage(), {image, fit: "stretch"}), size];
}

function textComponents(text: string): Component[] {
    return [Object.assign(new UiText(), {text, foreground: TextColor.packedRgb(TEXT_RGB), alignX: "center"})];
}

export function createSplashScreenEntities(world: World, content: SplashScreenContent): Entity[] {
    const entityManager = world.entityManager;
    const camera = entityManager.createEntity("splashCamera", [new Camera()]);
    const layout = Object.assign(new UiLayout(), {direction: "column", justify: "center", align: "center", gap: CONTENT_GAP_ROWS});
    const root = entityManager.createEntity("splashScreen", [layout, Object.assign(new UiBox(), {background: TextColor.packedRgb(BACKGROUND_RGB)})]);
    const parts = [
        ...(content.image === undefined ? [] : [imageComponents(content.image)]),
        ...(content.text === undefined ? [] : [textComponents(content.text)]),
    ];
    const children = parts.map(components => entityManager.createEntity("splashContent", [...components, new Parent(root)]));
    entityManager.addComponent(root, new Children(...children));
    return [camera, root, ...children];
}
