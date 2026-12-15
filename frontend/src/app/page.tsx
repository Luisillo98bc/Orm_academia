import LandingContent from "./landing-content";
import { getPublicSettings } from "@/lib/public-seo";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const settings = await getPublicSettings();
  return <LandingContent initialSettings={settings} />;
}
