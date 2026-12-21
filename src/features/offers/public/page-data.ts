import "server-only";
import { cache } from "react";
import { loadPublicOffer } from "../server/public";

/** One read of the offer per request, shared by the layout, the metadata and the page. */
export const publicOfferPage = cache(async (token: string) => {
  try {
    return await loadPublicOffer(token);
  } catch (error) {
    console.error("offer page failed", error instanceof Error ? error.name : "unknown");
    return null;
  }
});
