import OpenAI from "openai";
import sharp from "sharp";

import type { JobRecord, PhotoRecord } from "@/shared/types/job";
import { readS3Object } from "@/server/services/s3-storage";
import { fitImageSize } from "@/server/helpers/image-size";

const IMAGE_EDIT_MODEL = process.env.IMAGE_EDIT_MODEL?.trim() || "gpt-image-2.5-sunburst";
const IMAGE_EDIT_QUALITY = process.env.IMAGE_EDIT_QUALITY?.trim() || "high";
const IMAGE_EDIT_COMPLEXITY = process.env.IMAGE_EDIT_COMPLEXITY?.trim() || undefined;
const IMAGE_EDIT_MAX_EDGE = process.env.IMAGE_EDIT_MAX_EDGE?.trim() || "1600";

const imageEditTool = {
  type: "image_generation",
  model: IMAGE_EDIT_MODEL,
  action: "edit",
  output_format: "jpeg",
  output_compression: 90,
  quality: IMAGE_EDIT_QUALITY as OpenAI.Responses.Tool.ImageGeneration["quality"],
  complexity: IMAGE_EDIT_COMPLEXITY,
} as const;

const globalForOpenAI = globalThis as typeof globalThis & {
  openAIClient?: OpenAI;
};

export function getOpenAIClient(): OpenAI {
  if (!globalForOpenAI.openAIClient) {
    const apiKey = process.env.OPENAI_API_KEY?.trim();

    if (!apiKey) {
      throw new Error("Missing required environment variable: OPENAI_API_KEY");
    }

    globalForOpenAI.openAIClient = new OpenAI({ apiKey, maxRetries: 0 });
  }

  return globalForOpenAI.openAIClient;
}

export function getOpenAIErrorContext(error: unknown) {
  const apiError = error instanceof OpenAI.APIError ? error : undefined;

  return {
    errorName: error instanceof Error ? error.constructor.name : undefined,
    openAIRequestId: apiError?.requestID,
    statusCode: apiError?.status,
  };
}

function getImageEditPrompt(): string {
  const prompt = process.env.OPENAI_IMAGE_EDIT_PROMPT?.trim();

  if (!prompt) {
    throw new Error(
      "Missing required environment variable: OPENAI_IMAGE_EDIT_PROMPT",
    );
  }

  return prompt;
}

function getConstructionDebrisPrompt(): string {
  const prompt = process.env.OPENAI_CONSTRUCTION_DEBRIS_PROMPT?.trim();

  if (!prompt) {
    throw new Error(
      "Missing required environment variable: OPENAI_CONSTRUCTION_DEBRIS_PROMPT",
    );
  }

  return prompt;
}

function buildImageEditPrompt(
  additionalPrompt?: string,
  removeConstructionDebris = false,
): string {
  const existingPrompt = getImageEditPrompt();
  const promptParts = [existingPrompt];

  if (additionalPrompt?.trim()) {
    promptParts.push(
      `Additional user instructions for this image:\n${additionalPrompt.trim()}`,
    );
  }

  if (removeConstructionDebris) {
    promptParts.push(
      `Additional requested edit:\n${getConstructionDebrisPrompt()}`,
    );
  }

  return promptParts.join("\n\n");
}

async function getImageEditSize(originalKey: string): Promise<string> {
  const maxEdge = Number(IMAGE_EDIT_MAX_EDGE);
  if (!Number.isFinite(maxEdge)) {
    return IMAGE_EDIT_MAX_EDGE;
  }

  const { autoOrient: { width, height } } = await sharp(
    await readS3Object(originalKey),
  ).metadata();
  return fitImageSize(width, height, maxEdge);
}

export async function startOpenAIPhotoEdit(
  job: JobRecord,
  photo: PhotoRecord,
  imageUrl: string,
): Promise<string> {
  const size = await getImageEditSize(photo.originalKey);
  const response = await getOpenAIClient().responses.create({
    model: "gpt-5.5",
    background: true,
    metadata: { jobId: job.jobId, photoId: photo.photoId },
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: buildImageEditPrompt(
              job.additionalPrompt,
              job.removeConstructionDebris,
            ),
          },
          { type: "input_image", image_url: imageUrl, detail: "auto" },
        ],
      },
    ],
    tools: [{ ...imageEditTool, size }],
    tool_choice: { type: "image_generation" },
  });
  return response.id;
}
