import { InstallPage, installMetadata } from "@/features/marketing/install-page";

export const generateMetadata = () => installMetadata("en");

export default function Page() {
  return <InstallPage locale="en" />;
}
