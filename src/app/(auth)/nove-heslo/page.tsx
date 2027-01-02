import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";
import { WebAuthCard } from "@/features/auth/web-auth-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.reset");
  return { title: t("title") };
}

/** Reached from the recovery e-mail; the middleware requires the recovery session. */
export default async function ResetPasswordPage() {
  const t = await getTranslations("auth.reset");
  return (
    <WebAuthCard title={t("title")} description={t("description")}>
      <ResetPasswordForm />
    </WebAuthCard>
  );
}
