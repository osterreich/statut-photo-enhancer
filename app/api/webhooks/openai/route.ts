import { after } from "next/server";

import { getOpenAIClient } from "@/lib/openai-image-service";
import { saveProcessedPhoto } from "@/lib/photo-processor";

export async function POST(request: Request) {
  const secret = process.env.OPENAI_WEBHOOK_SECRET?.trim();
  if (!secret) {
    throw new Error("Missing required environment variable: OPENAI_WEBHOOK_SECRET");
  }

  const client = getOpenAIClient();
  let event;
  try {
    event = await client.webhooks.unwrap(
      await request.text(),
      request.headers,
      secret,
    );
  } catch {
    return Response.json({ message: "Invalid OpenAI webhook" }, { status: 400 });
  }

  if (event.type === "response.completed") {
    const responseId = event.data.id;
    after(async () => {
      const response = await client.responses.retrieve(responseId);
      const jobId = response.metadata?.jobId;
      const photoId = response.metadata?.photoId;
      if (!jobId || !photoId) {
        return;
      }

      const image = response.output.find(
        (item) => item.type === "image_generation_call",
      );
      if (!image?.result) {
        throw new Error(`OpenAI response ${responseId} has no image`);
      }

      await saveProcessedPhoto(
        jobId,
        photoId,
        Buffer.from(image.result, "base64"),
      );
    });
  }

  return new Response(null, { status: 204 });
}
