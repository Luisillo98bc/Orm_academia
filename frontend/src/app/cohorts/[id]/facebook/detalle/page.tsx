import { getFacebookMetadata } from "../metadata";

export { default } from "../page";

export function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return getFacebookMetadata(params, true);
}
