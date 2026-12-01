import type { Metadata } from "next";
import { APP_NAME } from "@/lib/constants";
import { manifestPath } from "./manifest";
import { startupImages } from "./splash";

/**
 * What the app, the sign-in pages and the website put in <head> for the
 * installed app (32.5): the manifest of the page's language, the iOS home
 * screen (standalone, title, a status bar the page runs under, start
 * screens). The home-screen icon of iOS is src/app/apple-icon.png.
 */
export function pwaMetadata(locale: string): Metadata {
  return {
    manifest: manifestPath(locale),
    applicationName: APP_NAME,
    appleWebApp: {
      capable: true,
      title: APP_NAME,
      // The page runs under the status bar; every top bar pads by the safe area.
      statusBarStyle: "black-translucent",
      startupImage: startupImages(),
    },
    // Older iOS reads only this name; newer ones the manifest.
    other: { "apple-mobile-web-app-capable": "yes" },
  };
}
