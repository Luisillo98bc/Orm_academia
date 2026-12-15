import { getFacebookMetadata } from "./metadata";
import CohortLandingPage from "../page";

export function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return getFacebookMetadata(params);
}

export default function FacebookCoursePage() {
  return <CohortLandingPage />;
}
