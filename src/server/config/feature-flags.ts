export function isAIProcessingEnabled(): boolean {
  return process.env.AI_PROCESSING_ENABLED?.trim().toLowerCase() !== "false";
}
