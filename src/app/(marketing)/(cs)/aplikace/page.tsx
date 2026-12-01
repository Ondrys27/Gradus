import { InstallPage, installMetadata } from "@/features/marketing/install-page";

export const generateMetadata = () => installMetadata("cs");

export default function Page() {
  return <InstallPage locale="cs" />;
}
