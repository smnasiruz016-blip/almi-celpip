import type Stripe from "stripe";
import { OLD_PRICE_IDS } from "@/lib/billing/price-ids";

// All AlmiWorld products share ONE Stripe account. A correctly signed payment event can therefore belong to another product:
// a direct Stripe endpoint sees every product's events, and a routing mistake can send one here. Such an event must never
// change an account in this product. (It happened once, in Oct 2026.)

/** The tag this product's checkout puts on its events; the same value is its id in almi-billing-router. */
export const PRODUCT_TAG = "almi-celpip";

export type EventOwner = "own" | "other" | "unknown";

type Meta = { metadata?: Record<string, string> | null } | null;
type Line = { price?: { id?: string } | null; plan?: { id?: string } | null; pricing?: { price_details?: { price?: string } | null } | null };
type Shape = {
  id?: string;
  metadata?: Record<string, string> | null;
  subscription?: string | { id: string } | null;
  subscription_details?: Meta;
  parent?: { subscription_details?: (Meta & { subscription?: string | { id: string } | null }) | null } | null;
  items?: { data?: Line[] } | null;
  lines?: { data?: Line[] } | null;
};

const shapeOf = (event: Stripe.Event) => event.data.object as unknown as Shape;
const ownPrices = () =>
  [process.env.STRIPE_PRICE_ID_MONTHLY, process.env.STRIPE_PRICE_ID_YEARLY, process.env.STRIPE_PRICE_ID, ...OLD_PRICE_IDS].map((p) => p?.trim()).filter((p): p is string => Boolean(p?.startsWith("price_")));

/**
 * Whose event is it? The price decides first (it is what the customer pays for), then the product tag.
 * "unknown": no tag and a price we do not sell today. That can be a subscription from before the tag existed, or on an
 * older price, so the caller must look it up before refusing it: a paying customer must not be cut off.
 */
export function eventOwner(event: Stripe.Event): EventOwner {
  const o = shapeOf(event), own = ownPrices();
  const prices = [...(o.items?.data ?? []), ...(o.lines?.data ?? [])].map((l) => l.price?.id ?? l.plan?.id ?? l.pricing?.price_details?.price);
  if (prices.some((p) => p && own.includes(p))) return "own";
  const tag = o.metadata?.product ?? o.parent?.subscription_details?.metadata?.product ?? o.subscription_details?.metadata?.product;
  if (tag) return tag === PRODUCT_TAG ? "own" : "other";
  return "unknown";
}

/** The subscription an event is about, or null. */
export function subscriptionIdOf(event: Stripe.Event): string | null {
  const o = shapeOf(event);
  if (event.type.startsWith("customer.subscription.")) return o.id ?? null;
  const s = o.subscription ?? o.parent?.subscription_details?.subscription ?? null;
  return typeof s === "string" ? s : s?.id ?? null;
}

/** May this event change an account here? isStored: is this subscription already saved on one of OUR accounts? */
export async function isOwnEvent(event: Stripe.Event, isStored: (subscriptionId: string) => Promise<boolean>): Promise<boolean> {
  const owner = eventOwner(event);
  if (owner !== "unknown") return owner === "own"; // another product's tag is never overruled by a stored id
  const id = subscriptionIdOf(event);
  return id ? isStored(id) : false;
}
