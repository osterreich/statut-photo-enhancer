export function isFreeBetaEnabled(): boolean {
  return process.env.FREE_BETA?.trim().toLowerCase() === "true";
}
