import type { Metadata } from "next";
import { absoluteSiteUrl } from "@/lib/public-seo";
import { generateMetadata as generateEditionMetadata } from "../layout";

export async function getFacebookMetadata(params: Promise<{ id: string }>, detail = false): Promise<Metadata> {
  const [edition, { id }] = await Promise.all([generateEditionMetadata({ params }), params]);
  const url = absoluteSiteUrl(`/cohorts/${id}/facebook${detail ? "/detalle" : ""}`);
  return {
    ...edition,
    alternates: { canonical: url },
    robots: { index: false },
    openGraph: { ...edition.openGraph, url },
  };
}
