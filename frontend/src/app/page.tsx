import LandingContent from "./landing-content";
import { ACADEMY_NAME, BRAND_ASSETS } from "@/lib/brand";
import { absoluteSiteUrl, getPublicSettings } from "@/lib/public-seo";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const settings = await getPublicSettings();
  const academyName = settings?.academyName || ACADEMY_NAME;
  const siteRoot = absoluteSiteUrl("/");

  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteRoot}#website`,
        url: siteRoot,
        name: academyName,
        alternateName: ["Valtekia", "Valtekia Academy", "Valtequia"],
        inLanguage: "es-PE",
        publisher: { "@id": `${siteRoot}#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${absoluteSiteUrl("/cursos")}?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": ["EducationalOrganization", "LocalBusiness"],
        "@id": `${siteRoot}#organization`,
        name: academyName,
        alternateName: ["Valtekia", "Valtekia Academy"],
        url: siteRoot,
        logo: {
          "@type": "ImageObject",
          url: absoluteSiteUrl(BRAND_ASSETS.icon512),
          width: 512,
          height: 512,
        },
        image: absoluteSiteUrl(BRAND_ASSETS.light),
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: `Catálogo de Programas — ${academyName}`,
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />
      <LandingContent initialSettings={settings} />
    </>
  );
}
