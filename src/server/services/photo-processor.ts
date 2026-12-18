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

function getWatermarkPath(): string {
  return process.env.WATERMARK_PATH?.trim() || DEFAULT_WATERMARK_PATH;
}

async function createPreview(original: Buffer): Promise<Buffer> {
  const image = sharp(original)
    .rotate()
    .resize({
      fit: "inside",
      height: 640,
      withoutEnlargement: true,
      width: 640,
    });
  const watermarkPath = getWatermarkPath();

  if (!fs.existsSync(watermarkPath)) {
    return image.jpeg({ quality: 82 }).toBuffer();
  }

  const background = { alpha: 0, b: 0, g: 0, r: 0 };
  const watermark = await sharp(watermarkPath)
    .resize({ width: 110, withoutEnlargement: true })
    .ensureAlpha()
    .rotate(-25, { background })
    .png()
    .toBuffer();
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const tile = await sharp(watermark)
    .resize({
      // Double the previous spacing on both axes.
      width: Math.min(218, info.width),
      height: Math.min(132, info.height),
      fit: "contain",
      withoutEnlargement: true,
      background,
    })
    .png()
    .toBuffer();

  return sharp(data, { raw: info })
    .composite([
      {
        blend: "over",
        input: tile,
        tile: true,
      },
    ])
    .jpeg({ quality: 82 })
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
