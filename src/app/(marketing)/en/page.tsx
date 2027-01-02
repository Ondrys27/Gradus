import { HomePage, homeMetadata } from "@/features/marketing/home-page";

// The plans and rates come from the server; refreshed once a day and on publishing.
export const revalidate = 86400;

export const generateMetadata = () => homeMetadata("en");

export default function Page() {
  return <HomePage locale="en" />;
}
