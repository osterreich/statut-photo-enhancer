import { after } from "next/server";

import { logger } from "@/lib/logger";
import { getOpenAIClient, getOpenAIErrorContext } from "@/lib/openai-image-service";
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
    logger.error("OpenAI webhook verification failed");
    return Response.json({ message: "Invalid OpenAI webhook" }, { status: 400 });
  }

  const webhook = { openAIEventId: event.id, eventType: event.type };

  if (event.type === "response.failed" || event.type === "response.incomplete") {
    logger.error("OpenAI photo edit did not complete", undefined, {
      ...webhook,
      responseId: event.data.id,
    });
  } else if (event.type === "response.completed") {
    const context = { ...webhook, responseId: event.data.id };
    logger.info("OpenAI webhook received", context);

    after(async () => {
      try {
        const response = await client.responses.retrieve(context.responseId);
        const jobId = response.metadata?.jobId;
        const photoId = response.metadata?.photoId;
        if (!jobId || !photoId) {
          logger.error("OpenAI response has no photo metadata", undefined, context);
          return;
        }

        const image = response.output.find(
          (item) => item.type === "image_generation_call",
        );
        if (!image?.result) {
          throw new Error(`OpenAI response ${context.responseId} has no image`);
        }

        await saveProcessedPhoto(
          jobId,
          photoId,
          Buffer.from(image.result, "base64"),
        );
      } catch (error) {
        logger.error("OpenAI webhook processing failed", undefined, {
          ...context,
          ...getOpenAIErrorContext(error),
        });
        throw error;
      }
    });
  } else {
    logger.info("OpenAI webhook received", webhook);
  }

  return new Response(null, { status: 204 });
}
