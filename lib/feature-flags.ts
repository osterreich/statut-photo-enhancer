export function isFreeBetaEnabled(): boolean {
  return process.env.FREE_BETA_ENABLED?.trim().toLowerCase() === "true";
}

export function isAIProcessingEnabled(): boolean {
  return process.env.AI_PROCESSING_ENABLED?.trim().toLowerCase() !== "false";
}
