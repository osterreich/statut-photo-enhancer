import fs from "node:fs";
import path from "node:path";

import sharp from "sharp";

import {
  markPhotoCompleted,
  markPhotoSaving,
} from "@/server/repositories/job";
import type { PhotoRecord } from "@/shared/types/job";
import { logger } from "@/server/helpers/logger";
import {
  createPhotoPreviewKey,
  createPhotoResultKey,
  readS3Object,
  writeS3Object,
} from "@/server/services/s3-storage";

const DEFAULT_WATERMARK_PATH = path.join(
  process.cwd(),
  "public",
  "watermark_relvo.png",
);
const PREVIEW_MAX_EDGE = 1600;
const PREVIEW_JPEG_OPTIONS = { quality: 92, chromaSubsampling: "4:4:4" };

function getWatermarkPath(): string {
  return process.env.WATERMARK_PATH?.trim() || DEFAULT_WATERMARK_PATH;
}

async function createPreview(original: Buffer): Promise<Buffer> {
  const image = sharp(original)
    .rotate()
    .resize({
      fit: "inside",
      height: PREVIEW_MAX_EDGE,
      withoutEnlargement: true,
      width: PREVIEW_MAX_EDGE,
    });
  const watermarkPath = getWatermarkPath();

  if (!fs.existsSync(watermarkPath)) {
    return image.jpeg(PREVIEW_JPEG_OPTIONS).toBuffer();
  }

  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const horizontal = info.width >= info.height;
  const longEdge = Math.max(info.width, info.height);
  const shortEdge = Math.min(info.width, info.height);
  const watermarkSize = Math.max(1, Math.round(Math.min(longEdge * 0.17, shortEdge / 2)));
  const { data: watermark, info: watermarkInfo } = await sharp(watermarkPath)
    .resize({
      width: watermarkSize,
      height: watermarkSize,
      fit: "inside",
      withoutEnlargement: true,
    })
    .ensureAlpha()
    .rotate(-25, { background: { alpha: 0, b: 0, g: 0, r: 0 } })
    .png()
    .toBuffer({ resolveWithObject: true });

  return sharp(data, { raw: info })
    .composite(
      [0.2, 0.5, 0.8].map((position) => ({
        input: watermark,
        left: Math.round(info.width * (horizontal ? position : 0.5) - watermarkInfo.width / 2),
        top: Math.round(info.height * (horizontal ? 0.5 : position) - watermarkInfo.height / 2),
      })),
    )
    .jpeg(PREVIEW_JPEG_OPTIONS)
    .toBuffer();
}

export async function saveProcessedPhoto(
  jobId: string,
  photoId: string,
  image: Buffer,
): Promise<void> {
  if (!(await markPhotoSaving(jobId, photoId))) {
    return;
  }

  const resultKey = createPhotoResultKey({ jobId, photoId });
  const previewKey = createPhotoPreviewKey({ jobId, photoId });
  const input = sharp(image);
  const { format } = await input.metadata();
  const result = format === "jpeg" ? image : await input.rotate().jpeg({ quality: 90 }).toBuffer();
  const preview = await createPreview(image);

  await Promise.all([
    writeS3Object({ body: result, contentType: "image/jpeg", key: resultKey }),
    writeS3Object({ body: preview, contentType: "image/jpeg", key: previewKey }),
  ]);
  await markPhotoCompleted(jobId, photoId, previewKey, resultKey);
  logger.info("PHOTO", "Processed photo and preview saved", { jobId, photoId });
}

export async function processOriginalPhoto(photo: PhotoRecord): Promise<void> {
  const original = await readS3Object(photo.originalKey);
  const image = await sharp(original).rotate().jpeg({ quality: 90 }).toBuffer();
  await saveProcessedPhoto(photo.jobId, photo.photoId, image);
}
