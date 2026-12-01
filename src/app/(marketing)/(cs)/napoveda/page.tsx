import { HelpPage, helpMetadata } from "@/features/marketing/help/help-page";

export const revalidate = 3600;
export const generateMetadata = () => helpMetadata("cs");

export default function Page() {
  return <HelpPage locale="cs" />;
}
