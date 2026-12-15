import Stripe from "stripe";

import { logger } from "@/server/helpers/logger";
import { getStripeConfig } from "@/server/config/stripe";

let stripeClient: Stripe | undefined;

export function getStripeClient(): Stripe {
  if (!stripeClient) {
    stripeClient = new Stripe(getStripeConfig().secretKey);
  }

  return stripeClient;
}

export async function getPhotoPrice() {
  try {
    const { priceId } = getStripeConfig();
    const price = await getStripeClient().prices.retrieve(priceId, undefined, { timeout: 5000, maxNetworkRetries: 0 });
    const { unit_amount: unitAmount, product } = price;
    if (!price.active || price.type !== "one_time" || price.currency !== "pln" ||
      unitAmount === null || !Number.isInteger(unitAmount) || unitAmount <= 0) {
      logger.error("STRIPE", "STRIPE_PRICE_ID must refer to an active one-time Price with a positive PLN amount");
      return null;
    }
    return { unitAmount, productId: typeof product === "string" ? product : product.id };
  } catch (error) {
    logger.error("STRIPE", "Photo price lookup failed", { error });
    return null;
  }
}
