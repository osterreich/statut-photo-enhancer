import OpenAI, { toFile } from "openai";

const IMAGE_EDIT_MODEL = "gpt-image-2.5-sunburst";

const globalForOpenAI = globalThis as typeof globalThis & {
  openAIClient?: OpenAI;
};

function getOpenAIClient(): OpenAI {
  if (!globalForOpenAI.openAIClient) {
    const apiKey = process.env.OPENAI_API_KEY?.trim();

    if (!apiKey) {
      throw new Error("Missing required environment variable: OPENAI_API_KEY");
    }

    globalForOpenAI.openAIClient = new OpenAI({ apiKey });
  }

  return globalForOpenAI.openAIClient;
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

export async function editPhotoWithOpenAI({
  contentType,
  fileName,
  image,
}: {
  contentType: string;
  fileName: string;
  image: Buffer;
}): Promise<Buffer> {
  const inputFile = await toFile(image, fileName, { type: contentType });
  const response = await getOpenAIClient().images.edit({
    image: inputFile,
    model: IMAGE_EDIT_MODEL,
    output_format: "png",
    prompt: getImageEditPrompt(),
    quality: "high",
  });
  const imageBase64 = response.data?.[0]?.b64_json;

  if (!imageBase64) {
    throw new Error("OpenAI image edit returned no image");
  }

  return Buffer.from(imageBase64, "base64");
}
