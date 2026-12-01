import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buildManifest, MANIFEST_LOCALES, type ManifestLocale } from "@/features/pwa/manifest";
import { APP_NAME } from "@/lib/constants";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return MANIFEST_LOCALES.map((locale) => ({ file: `${locale}.webmanifest` }));
}

/** The web app manifest in one language (32.5): /manifest/cs.webmanifest, /manifest/en.webmanifest. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const locale = file.replace(/\.webmanifest$/, "") as ManifestLocale;
  if (!MANIFEST_LOCALES.includes(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "pwa.manifest" });
  const manifest = buildManifest(locale, {
    description: t("description", { appName: APP_NAME }),
    shortcuts: {
      newTask: t("shortcuts.newTask"),
      newContact: t("shortcuts.newContact"),
      calendar: t("shortcuts.calendar"),
      grady: t("shortcuts.grady"),
    },
  });
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" },
  });
}
