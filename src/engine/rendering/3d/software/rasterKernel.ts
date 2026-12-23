export const TRI_STRIDE = 23;

export function rasterizeTriangleBand(
    trisF: Float32Array,
    trisI: Int32Array,
    triCount: number,
    indexListOrNull: Int32Array | null,
    indexStart: number,
    indexCount: number,
    depthLayer: Float32Array,
    colorLayer: Int32Array,
    texels: Int32Array,
    textureTable: Int32Array,
    width: number,
    yStart: number,
    yEnd: number,
    maxDepthFade: number,
    quantMask: number,
): void {
    const NEAR = 0.1;
    const strideSlots = 23;
    const descriptorStride = 49;
    const levelStride = 3;
    const descriptorLevelsOffset = 1;
    const cellCenter = 0.5;
    const alphaCutoff = 128;
    const channelMax = 255;
    const invFade = 1 / maxDepthFade;
    const iterations = indexListOrNull === null ? triCount : indexCount;

    for (let i = 0; i < iterations; i++) {
        const t = indexListOrNull === null ? i : indexListOrNull[indexStart + i];
        const o = t * strideSlots;
        const x0 = trisF[o], y0 = trisF[o + 1];
        const x1 = trisF[o + 2], y1 = trisF[o + 3];
        const x2 = trisF[o + 4], y2 = trisF[o + 5];
        const izA = trisF[o + 6], izB = trisF[o + 7], izC = trisF[o + 8];
        const colorA = trisI[o + 9], colorB = trisI[o + 10], colorC = trisI[o + 11];
        const rA = (colorA >> 16) & 255, gA = (colorA >> 8) & 255, bA = colorA & 255;
        const rDeltaB = ((colorB >> 16) & 255) - rA, gDeltaB = ((colorB >> 8) & 255) - gA, bDeltaB = (colorB & 255) - bA;
        const rDeltaC = ((colorC >> 16) & 255) - rA, gDeltaC = ((colorC >> 8) & 255) - gA, bDeltaC = (colorC & 255) - bA;
        const specularA = trisI[o + 20], specularB = trisI[o + 21], specularC = trisI[o + 22];
        const specular = (specularA | specularB | specularC) !== 0;
        let rSpecularA = 0, gSpecularA = 0, bSpecularA = 0;
        let rSpecularDeltaB = 0, gSpecularDeltaB = 0, bSpecularDeltaB = 0;
        let rSpecularDeltaC = 0, gSpecularDeltaC = 0, bSpecularDeltaC = 0;
        if (specular) {
            rSpecularA = (specularA >> 16) & 255; gSpecularA = (specularA >> 8) & 255; bSpecularA = specularA & 255;
            rSpecularDeltaB = ((specularB >> 16) & 255) - rSpecularA; gSpecularDeltaB = ((specularB >> 8) & 255) - gSpecularA; bSpecularDeltaB = (specularB & 255) - bSpecularA;
            rSpecularDeltaC = ((specularC >> 16) & 255) - rSpecularA; gSpecularDeltaC = ((specularC >> 8) & 255) - gSpecularA; bSpecularDeltaC = (specularC & 255) - bSpecularA;
        }

        const textureId = trisI[o + 18];
        const textured = textureId >= 0;
        let levelOffset = 0, levelWidth = 1, levelHeight = 1;
        let uzA = 0, uzB = 0, uzC = 0, vzA = 0, vzB = 0, vzC = 0;
        if (textured) {
            const entry = textureId * descriptorStride + descriptorLevelsOffset + trisI[o + 19] * levelStride;
            levelOffset = textureTable[entry];
            levelWidth = textureTable[entry + 1];
            levelHeight = textureTable[entry + 2];
            uzA = trisF[o + 12] * izA; vzA = trisF[o + 13] * izA;
            uzB = trisF[o + 14] * izB; vzB = trisF[o + 15] * izB;
            uzC = trisF[o + 16] * izC; vzC = trisF[o + 17] * izC;
        }

        let minXf = x0 < x1 ? x0 : x1; if (x2 < minXf) minXf = x2;
        let maxXf = x0 > x1 ? x0 : x1; if (x2 > maxXf) maxXf = x2;
        let minYf = y0 < y1 ? y0 : y1; if (y2 < minYf) minYf = y2;
        let maxYf = y0 > y1 ? y0 : y1; if (y2 > maxYf) maxYf = y2;

        let minX = Math.floor(minXf); if (minX < 0) minX = 0;
        let maxX = Math.ceil(maxXf); if (maxX > width) maxX = width;
        let minY = Math.floor(minYf); if (minY < yStart) minY = yStart;
        let maxY = Math.ceil(maxYf); if (maxY > yEnd) maxY = yEnd;
        if (minX >= maxX || minY >= maxY) continue;

        const aAB = y0 - y1, bAB = x1 - x0, cAB = (y1 - y0) * x0 - (x1 - x0) * y0;
        const aBC = y1 - y2, bBC = x2 - x1, cBC = (y2 - y1) * x1 - (x2 - x1) * y1;
        const aCA = y2 - y0, bCA = x0 - x2, cCA = (y0 - y2) * x2 - (x0 - x2) * y2;

        const area2 = aAB * x2 + bAB * y2 + cAB;
        if (area2 >= 0) continue;
        const invArea = 1 / area2;

        const sampleX = minX + cellCenter, sampleY = minY + cellCenter;
        let rowAB = aAB * sampleX + bAB * sampleY + cAB;
        let rowBC = aBC * sampleX + bBC * sampleY + cBC;
        let rowCA = aCA * sampleX + bCA * sampleY + cCA;

        for (let y = minY; y < maxY; y++, rowAB += bAB, rowBC += bBC, rowCA += bCA) {
            if ((rowAB > 0 && aAB >= 0) || (rowBC > 0 && aBC >= 0) || (rowCA > 0 && aCA >= 0)) continue;
            let eAB = rowAB, eBC = rowBC, eCA = rowCA, x = minX;
            while (x < maxX && (eAB > 0 || eBC > 0 || eCA > 0)) {
                eAB += aAB;
                eBC += aBC;
                eCA += aCA;
                x++;
            }
            for (let idx = y * width + x; x < maxX && eAB <= 0 && eBC <= 0 && eCA <= 0; x++, idx++, eAB += aAB, eBC += aBC, eCA += aCA) {
                const wA = eBC * invArea;
                const wB = eCA * invArea;
                const wC = eAB * invArea;

                const depth = 1 / (izA * wA + izB * wB + izC * wC);
                if (!(depth >= NEAR) || depthLayer[idx] < depth) continue;

                let rVertex = rA + rDeltaB * wB + rDeltaC * wC;
                let gVertex = gA + gDeltaB * wB + gDeltaC * wC;
                let bVertex = bA + bDeltaB * wB + bDeltaC * wC;
                if (rVertex > channelMax) rVertex = channelMax;
                if (gVertex > channelMax) gVertex = channelMax;
                if (bVertex > channelMax) bVertex = channelMax;

                if (textured) {
                    const u = (uzA * wA + uzB * wB + uzC * wC) * depth;
                    const v = (vzA * wA + vzB * wB + vzC * wC) * depth;
                    const tx = ((u - Math.floor(u)) * levelWidth) | 0;
                    const ty = ((v - Math.floor(v)) * levelHeight) | 0;
                    const texel = texels[levelOffset + ty * levelWidth + tx];
                    if ((texel >>> 24) < alphaCutoff) continue;
                    rVertex = ((texel >> 16) & 255) * rVertex / channelMax;
                    gVertex = ((texel >> 8) & 255) * gVertex / channelMax;
                    bVertex = (texel & 255) * bVertex / channelMax;
                }
                if (specular) {
                    rVertex += rSpecularA + rSpecularDeltaB * wB + rSpecularDeltaC * wC;
                    gVertex += gSpecularA + gSpecularDeltaB * wB + gSpecularDeltaC * wC;
                    bVertex += bSpecularA + bSpecularDeltaB * wB + bSpecularDeltaC * wC;
                    if (rVertex > channelMax) rVertex = channelMax;
                    if (gVertex > channelMax) gVertex = channelMax;
                    if (bVertex > channelMax) bVertex = channelMax;
                }
                let fade = 1 - depth * invFade;
                if (fade < 0) fade = 0;
                else if (fade > 1) fade = 1;

                depthLayer[idx] = depth;
                colorLayer[idx] = ((Math.ceil(fade * rVertex) << 16) | (Math.ceil(fade * gVertex) << 8) | Math.ceil(fade * bVertex)) & quantMask;
            }
        }
    }
}

export function sumSamples(
    depthLayer: Float32Array,
    colorLayer: Int32Array,
    nearestDepth: Float32Array,
    redAndBlueSums: Int32Array,
    greenAndUncoveredSums: Int32Array,
    width: number,
    samplesX: number,
    samplesY: number,
    yStart: number,
    yEnd: number,
): void {
    const redAndBlueBits = 0xff00ff, greenBits = 0x00ff00, oneUncovered = 1 << 20;
    const rowStride = width * samplesX, nextSampleRow = rowStride - samplesX;
    let sum = (yStart / samplesY | 0) * width;

    for (let y = yStart; y < yEnd; y += samplesY) {
        const rowStart = y * rowStride, rowEnd = rowStart + rowStride;
        for (let left = rowStart; left < rowEnd; left += samplesX, sum++) {
            let nearest = Infinity, redAndBlue = 0, greenAndUncovered = 0, sample = left;
            for (let row = 0; row < samplesY; row++, sample += nextSampleRow) {
                for (let column = 0; column < samplesX; column++, sample++) {
                    const depth = depthLayer[sample];
                    if (depth === Infinity) {
                        greenAndUncovered += oneUncovered;
                        continue;
                    }
                    if (depth < nearest) nearest = depth;
                    const color = colorLayer[sample];
                    redAndBlue += color & redAndBlueBits;
                    greenAndUncovered += color & greenBits;
                }
            }
            nearestDepth[sum] = nearest;
            redAndBlueSums[sum] = redAndBlue;
            greenAndUncoveredSums[sum] = greenAndUncovered;
        }
    }
}
