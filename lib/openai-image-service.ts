import OpenAI from "openai";

import type { JobRecord, PhotoRecord } from "@/lib/job-types";

const IMAGE_EDIT_MODEL = "gpt-image-2.5-sunburst";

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

export async function startOpenAIPhotoEdit(
  job: JobRecord,
  photo: PhotoRecord,
  imageUrl: string,
): Promise<string> {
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
    tools: [
      {
        type: "image_generation",
        model: IMAGE_EDIT_MODEL,
        action: "edit",
        output_format: "png",
        quality: "high",
      },
    ],
    tool_choice: { type: "image_generation" },
  });
  return response.id;
}
