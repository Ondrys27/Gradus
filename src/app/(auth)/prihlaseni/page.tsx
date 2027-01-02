import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { authLinkClass } from "@/features/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";
import { WebAuthCard } from "@/features/auth/web-auth-card";
import { APP_NAME } from "@/lib/constants";
import { localizedPath } from "@/lib/routes";
import { isPublicSignupEnabled } from "@/lib/signup";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.login");
  return { title: t("title") };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; confirm?: string; deleted?: string }>;
}) {
  const { next, confirm, deleted } = await searchParams;
  const [t, locale] = await Promise.all([getTranslations("auth.login"), getLocale()]);

  return (
    <WebAuthCard
      title={t("title")}
      description={t("description", { appName: APP_NAME })}
      footer={t.rich(isPublicSignupEnabled() ? "noAccountPublic" : "noAccount", {
        link: (chunks) => (
          <Link href={localizedPath("register", locale)} className={authLinkClass}>
            {chunks}
          </Link>
        ),
      })}
    >
      <LoginForm next={next} confirmExpired={confirm === "expired"} deleted={deleted === "1"} />
    </WebAuthCard>
  );
}
