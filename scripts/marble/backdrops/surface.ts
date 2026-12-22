import {BLACK, Color} from "./color";

export class Surface {
    public x = 0;
    public y = 0;
    public z = 0;
    public worldX = 0;
    public worldY = 0;
    public worldZ = 0;
    public normalX = 0;
    public normalY = 0;
    public normalZ = 0;
    public red = 0;
    public green = 0;
    public blue = 0;
    public glowRed = 0;
    public glowGreen = 0;
    public glowBlue = 0;
    public reflectance = 0;
    public roughness = 0;
    public metallic = 0;

    public setColor(color: Color): void {
        this.red = color[0];
        this.green = color[1];
        this.blue = color[2];
    }

    public blend(color: Color, amount: number): void {
        this.red += (color[0] - this.red) * amount;
        this.green += (color[1] - this.green) * amount;
        this.blue += (color[2] - this.blue) * amount;
    }

    public shade(factor: number): void {
        this.red *= factor;
        this.green *= factor;
        this.blue *= factor;
    }

    public setGlow(color: Color, strength: number): void {
        this.glowRed = color[0] * strength;
        this.glowGreen = color[1] * strength;
        this.glowBlue = color[2] * strength;
    }

    public setFinish(finish: Finish): void {
        this.reflectance = finish.reflectance;
        this.roughness = finish.roughness;
        this.metallic = finish.metallic;
    }
}

export interface Finish {
    readonly reflectance: number;
    readonly roughness: number;
    readonly metallic: number;
}

export type Material = (surface: Surface) => void;

export const MATTE: Finish = {reflectance: 0, roughness: 1, metallic: 0};
export const SATIN: Finish = {reflectance: 0.04, roughness: 0.35, metallic: 0};
export const LACQUER: Finish = {reflectance: 0.05, roughness: 0.2, metallic: 0};
export const GLASSY: Finish = {reflectance: 0.07, roughness: 0.02, metallic: 0};
export const BRUSHED_METAL: Finish = {reflectance: 0.6, roughness: 0.38, metallic: 1};
export const WORN_METAL: Finish = {reflectance: 0.45, roughness: 0.55, metallic: 1};

export function plain(color: Color, finish: Finish): Material {
    return surface => {
        surface.setColor(color);
        surface.setFinish(finish);
    };
}

export function glowing(color: Color, strength: number): Material {
    return surface => {
        surface.setColor(BLACK);
        surface.setFinish(MATTE);
        surface.setGlow(color, strength);
    };
}
