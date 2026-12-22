import {describe, expect, test} from "../../testing/harness";
import {registerBuiltinImageDecoders} from "./builtinDecoders";
import {decodeJpeg} from "./jpeg";
import {decodeImageFile} from "./decodedImage";
import {Texture} from "../../rendering/3d/texture";
import {inflate} from "./inflate";
import {decodeBase64} from "../../scene/base64";
import {fsFileSource} from "../../testing/fsFileSource";
import type {SyncFileSystem} from "../../testing/fsFileSource";

const FLAT_16X16_QUALITY_100 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAAQABADAREAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8vK6z/qBCgAoAKAP/2Q==";
const GRADIENT_32X24_444 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAYACADAREAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD4k0jwH9393+lfvdbMfM+eyzNdtTtdJ8B9P3f6V4VbMfM/WMszXbU7TSfAfT93+leDWzHzP1jLM121O10jwH9393+leFWzHzP1jLM121MzSPAn3f3f6V1Vsx8z/JTLM121O10nwJ0/d/pXhVsx8z9YyzNdtTtNJ8CdP3f6V4NbMfM/WMszXbU7XSPAn3f3f6V4NbMfM/WMszXbUzNI8B/d/d/pXXWzHzP8lMszXbU7TSfAfT93+leDWzHzP1jLM121O10nwH0/d/pXg1sx8z9YyzNdtTtNI8B/d/d/pXhVsx8z9XyzNdtT/9k=";
const GRADIENT_45X35_420 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAjAC0DASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD4K0/wv0+T9K6XT/C/T5P0rudP8L9Pk/Sul0/wv0+T9K/ZcTm/mfPZLnu2pw2n+F+nyfpXS6f4X6fJ+ldzp/hfp8n6V0un+F+nyfpXyuJzfzP3zJc921OG0/wv0+T9K6K28L/u/ufpXeaf4X6fJ+ldFbeF/wB39z9K+XxGb67n7xk+e+7ueT6f4X6fJ+ldLp/hfp8n6V3On+F+nyfpXS6f4X6fJ+lePic38z/IXJc921OG0/wv0+T9K6XT/C/T5P0rudP8L9Pk/Sul0/wv0+T9K+VxOb+Z++ZLnu2pw2n+F+nyfpXQ23hf939z9K73T/C/T5P0robbwv8Au/ufpXy+IzfXc/eMnz33dzxLT7aLj5BXS6fbRcfIK57T+1dLp/au7Etn+WuSyemp0On20XHyCul0+2i4+QVz2n9q6XT+1fK4ls/fMlk9NToNPtouPkFdFbW0Xl/cFYWn9q6G2/1dfL4hu5+8ZPJ8u5//2Q==";
const GRADIENT_40X24_444 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAYACgDAREAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD4g03wH0/d/pX79VzHzPl8Bmu2p1Om+A+n7v8ASvIq5j5n6LgM121Oq03wH0/d/pXj1cx8z9GwGa7anVab4D6fu/0rx6uY+Z+jYDNdtTqdN8B9P3f6V5FXMfM/RcBmu2ph6b4E6fu/0r0KuY+Z/kNgM121Oq03wJ0/d/pXj1cx8z9FwGa7anVab4E6fu/0ryKuY+Z+jYDNdtTqtN8CdP3f6V49XMfM/RsBmu2p1Om+BOn7v9K8irmPmfouAzXbUw9N8B9P3f6V31cx8z/IXAZrtqdVpvgPp+7/AEryKuY+Z+jYDNdtTqtN8B9P3f6V49XMfM/RsBmu2p1Wm+A+n7v9K8irmPmfo2AzXbU6nTfAfT93+lePVzHzP0XAZrtqf//Z";
const GRADIENT_40X24_444_RESTART_EVERY_2 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAYACgDAREAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/90ABAAC/9oADAMBAAIRAxEAPwD4g03wH0/d/pX79VzHzPl8Bmu2p1Om+A+n7v8ASvIq5j5n6LgM121P/9D5z03wH0/d/pX6fVzHzP2PAZrtqdVpvgPp+7/SvHq5j5n6NgM121P/0eG03wH0/d/pX0FXMfM/u7AZrtqYem+BOn7v9K9CrmPmf5DYDNdtT//S5TTfAnT93+lexVzHzPznAZrtqdVpvgTp+7/SvIq5j5n6NgM121P/0+p03wJ0/d/pXkVcx8z9GwGa7anU6b4E6fu/0ryKuY+Z+i4DNdtT/9TttN8B9P3f6V4FXMfM/hDAZrtqdVpvgPp+7/SvIq5j5n6NgM121P/V+itN8B9P3f6V+Y1cx8z8cwGa7anVab4D6fu/0ryKuY+Z+jYDNdtT/9b7d03wH0/d/pX4FVzHzPqMBmu2p//Z";
const GRADIENT_40X24_420 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAYACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD4g03wH0/d/pXU6b4D6fu/0r2HTfAnT93+ldVpvgTp+7/Sv0vFcQ/3j4jIeKtvePHtN8B9P3f6V1Wm+A+n7v8ASvYdN8CdP3f6V1Wm+BOn7v8ASvkMVxD/AHj+i8h4q2948d03wH0/d/pWn/wgf/TP9K9403wJ0/d/pWl/wgn/AEz/AEr5erxD73xH7xguKv3K945HTfAfT93+ldVpvgPp+7/StPTe1dVpvavj8Vj6/c/xSyHM8RpqZmm+A+n7v9K6rTfAfT93+laWm9q6rTe1fIYrH1+5/ReQ5niNNTM03wH0/d/pWl/wgf8A0z/Sur03tWlXy9XH1+bc/eMFmeI9itT/2Q==";
const GRADIENT_40X24_420_RESTART_EVERY_1 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAYACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/90ABAAB/9oADAMBAAIRAxEAPwD4g03wH0/d/pXU6b4D6fu/0r2HTfAnT93+ldVpvgTp+7/Sv0vFcQ/3j4jIeKtveP/Q+c9N8B9P3f6V1Wm+A+n7v9K9h03wJ0/d/pXVab4E6fu/0r3MVxD/AHj9UyHirb3j/9HhtN8B9P3f6Vp/8IH/ANM/0r3jTfAnT93+laX/AAgn/TP9K46vEPvfEf2ZguKv3K94/9LttN8B9P3f6V1Wm+A+n7v9K09N7V1Wm9q+DxWPr9z+HshzPEaan//T+itN8B9P3f6V1Wm+A+n7v9K0tN7V1Wm9q/FMVj6/c/KchzPEaan/1Pt3TfAfT93+laX/AAgf/TP9K6vTe1aVfzZVx9fm3PosFmeI9itT/9k=";
const GREYSCALE_20X9_QUALITY_100 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAAJABQBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/AKfws/4J6eFfAPhXWPHXjr4Q+H/BfgjwX4f1XxZ4x8Y+LP2btO8OeFfCfhXw5p1xrHiHxN4m8Q6x/wAENrPSNB8P6DpFneaprOs6peWunaXp1rc319cwW0Esq8/4k/ax/Zs8K/8ACWeAP2Z/CH7P/jHxbYf8Ir/whX7QH2n/AIJOfEr4E6j9q/4R3WvEn/FqfH/wv/Yt+NutfY9MuNe8Ff8AE2vPhr/Z3jG1/wCEksP+Ex8JWFnF4q8Zg+E2o+NLvW/GOsfE3w/Z6v4s8Qa14m1Sz8J/HDwr4B8K2uo69fzapfW3hnwL4F/4La+HPBHgvw/Bc3UsWjeE/B3h7QfCvhzTlttH8PaNpekWdnYwerfs/wD/AC5f9s/6V+4H7P8A/wAuX/bP+lfr14M/5AFp+P8A6Clf/9k=";

const disk = {files: fsFileSource(require("fs") as SyncFileSystem), inflate};

function flatRgba(width: number, height: number, r: number, g: number, b: number): Uint8Array {
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < rgba.length; i += 4) {
        rgba[i] = r;
        rgba[i + 1] = g;
        rgba[i + 2] = b;
        rgba[i + 3] = 255;
    }
    return rgba;
}

function gradientRgba(width: number, height: number): Uint8Array {
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            rgba[i] = Math.round(x * 255 / Math.max(1, width - 1));
            rgba[i + 1] = Math.round(y * 255 / Math.max(1, height - 1));
            rgba[i + 2] = 128;
            rgba[i + 3] = 255;
        }
    }
    return rgba;
}

interface ErrorStats {
    max: number;
    mean: number;
}

function colorError(expected: Uint8Array, actual: Uint8Array): ErrorStats {
    let max = 0, total = 0, count = 0;
    for (let i = 0; i < expected.length; i += 4) {
        for (let channel = 0; channel < 3; channel++) {
            const difference = Math.abs(expected[i + channel] - actual[i + channel]);
            max = Math.max(max, difference);
            total += difference;
            count++;
        }
        expect(actual[i + 3]).toBe(255);
    }
    return {max, mean: total / count};
}

function decodedRgba(width: number, height: number, jpegBase64: string): Uint8Array {
    const decoded = decodeJpeg(decodeBase64(jpegBase64));
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
    return decoded.rgba;
}

function distinctColorCount(rgba: Uint8Array, stride: number): number {
    const seen = new Set<number>();
    for (let i = 0; i < rgba.length; i += 4 * stride) seen.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
    return seen.size;
}

registerBuiltinImageDecoders();

describe("decodeJpeg", () => {
    test("decodes a flat colour at quality 100 within +-2", () => {
        const source = flatRgba(16, 16, 200, 30, 90);
        const error = colorError(source, decodedRgba(16, 16, FLAT_16X16_QUALITY_100));
        expect(error.max).toBeLessThan(3);
    });

    test("decodes a 4:4:4 gradient at quality 90 with bounded error", () => {
        const source = gradientRgba(32, 24);
        const error = colorError(source, decodedRgba(32, 24, GRADIENT_32X24_444));
        expect(error.max).toBeLessThan(16);
        expect(error.mean).toBeLessThan(3);
    });

    test("decodes odd-sized 4:2:0 images with chroma upsampling and edge cropping", () => {
        const source = gradientRgba(45, 35);
        const error = colorError(source, decodedRgba(45, 35, GRADIENT_45X35_420));
        expect(error.max).toBeLessThan(16);
        expect(error.mean).toBeLessThan(4);
    });

    test("restart intervals reproduce the exact same pixels as one continuous scan", () => {
        const continuous = decodedRgba(40, 24, GRADIENT_40X24_444);
        const restarted = decodedRgba(40, 24, GRADIENT_40X24_444_RESTART_EVERY_2);
        const restartedSubsampled = decodedRgba(40, 24, GRADIENT_40X24_420_RESTART_EVERY_1);
        const continuousSubsampled = decodedRgba(40, 24, GRADIENT_40X24_420);
        expect(Array.from(restarted)).toEqual(Array.from(continuous));
        expect(Array.from(restartedSubsampled)).toEqual(Array.from(continuousSubsampled));
    });

    test("decodes a greyscale one-component frame", () => {
        const width = 20, height = 9;
        const source = new Uint8Array(width * height * 4);
        for (let i = 0; i < width * height; i++) {
            const value = (i * 7) & 255;
            source[i * 4] = source[i * 4 + 1] = source[i * 4 + 2] = value;
            source[i * 4 + 3] = 255;
        }
        const decoded = decodedRgba(width, height, GREYSCALE_20X9_QUALITY_100);
        for (let i = 0; i < decoded.length; i += 4) {
            expect(decoded[i]).toBe(decoded[i + 1]);
            expect(decoded[i]).toBe(decoded[i + 2]);
        }
        expect(colorError(source, decoded).max).toBeLessThan(3);
    });

    test("rejects progressive, non-JPEG and truncated data with clear messages", () => {
        const encoded = decodeBase64(GRADIENT_32X24_444);
        const progressive = new Uint8Array(encoded);
        for (let i = 0; i + 1 < progressive.length; i++) {
            if (progressive[i] === 0xFF && progressive[i + 1] === 0xC0) {
                progressive[i + 1] = 0xC2;
                break;
            }
        }
        expect(() => decodeJpeg(progressive)).toThrow("Progressive");
        expect(() => decodeJpeg(new Uint8Array([1, 2, 3, 4]))).toThrow("SOI");
        expect(() => decodeJpeg(encoded.subarray(0, encoded.length - 60))).toThrow("truncated");
    });

    test("decodes the demo cat textures (4:2:0, restart intervals, Adobe marker)", () => {
        const diffuse = decodeImageFile("./demo/3d/models/cat/Cat_diffuse.jpg", disk);
        expect(diffuse.width).toBe(1024);
        expect(diffuse.height).toBe(1024);
        expect(distinctColorCount(diffuse.rgba, 4099)).toBeGreaterThan(16);

        const bump = decodeImageFile("./demo/3d/models/cat/Cat_bump.jpg", disk);
        expect(bump.width).toBe(1024);
        expect(distinctColorCount(bump.rgba, 4099)).toBeGreaterThan(16);

        const texture = Texture.fromFile("./demo/3d/models/cat/Cat_diffuse.jpg", disk);
        expect(texture.width).toBe(512);
        expect(texture.levels.length).toBe(10);
    });
});
