import { ACADEMY_NAME, VALECODE_ASSETS } from "@/lib/brand";
import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fraunces",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});
import { ThemeProvider } from "@/components/theme-provider";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { FloatingWhatsApp } from "@/components/floating-whatsapp";
import { AuthProvider } from "@/components/auth-provider";
import { ConfirmProvider } from "@/components/confirm-provider";
import { PrivacyConsentBanner } from "@/components/privacy-consent-banner";
import { PwaProvider } from "@/components/pwa-provider";
import { OfflineIndicator } from "@/components/offline-indicator";
import { GoogleAnalytics } from "@/components/google-analytics";
import {
  absoluteSiteUrl,
  absoluteMediaUrl,
  getPublicCourses,
  getPublicSettings,
  siteUrl,
} from "@/lib/public-seo";

import { AcademyToaster } from "@/components/ui/academy-toaster";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f9fc" },
    { media: "(prefers-color-scheme: dark)", color: "#070c17" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const [settings, courses] = await Promise.all([
    getPublicSettings(),
    getPublicCourses(),
  ]);

  const academyName = settings?.academyName || ACADEMY_NAME;
  const courseNames = Array.from(
    new Set(courses.map((course) => course.name).filter(Boolean)),
  );
  const serviceSummary =
    courseNames.length > 0
      ? courseNames.slice(0, 5).join(", ")
      : "Programación, Robótica, Desarrollo Web Fullstack, Python, Diseño UX/UI y Cloud Computing";

  const title = `${academyName} | Academia de Cursos Virtuales en Vivo y Tecnología`;
  const description =
    settings?.description ||
    `${academyName}: talleres y cursos en vivo de ${serviceSummary} para niños, adolescentes y jóvenes. Clases prácticas por Google Meet, seguimiento en campus virtual, pago en cuotas y certificados digitales verificables con QR.`;

  const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();

  return {
    metadataBase: new URL(siteUrl),
    applicationName: academyName,
    title: {
      default: title,
      template: `%s | ${academyName}`,
    },
    description,
    icons: {
      shortcut: "/favicon.ico",
      apple: [{ url: VALECODE_ASSETS.icon180, sizes: "180x180", type: "image/png" }],
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: VALECODE_ASSETS.icon48, sizes: "48x48", type: "image/png" },
        { url: absoluteMediaUrl(settings?.faviconUrl) || VALECODE_ASSETS.icon192, sizes: "192x192", type: "image/png" },
        { url: VALECODE_ASSETS.icon512, sizes: "512x512", type: "image/png" },
      ],
    },
    keywords: [
      academyName,
      "cursos de programación para niños",
      "cursos de programación para adolescentes y jóvenes",
      "talleres de robótica educativa",
      "clases de tecnología en vivo",
      "curso de desarrollo web fullstack",
      "curso de python y datos",
      "curso de diseño ux ui",
      "curso de cloud computing",
      "marketing digital y analítica",
      "certificados digitales con QR",
      "academia virtual de tecnología",
      ...courseNames,
    ],
    alternates: {
      canonical: absoluteSiteUrl("/"),
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    ...(googleVerification
      ? {
          verification: {
            google: googleVerification,
          },
        }
      : {}),
    openGraph: {
      type: "website",
      locale: "es_PE",
      url: absoluteSiteUrl("/"),
      siteName: academyName,
      title,
      description,
      images: [{ url: absoluteSiteUrl(VALECODE_ASSETS.light), alt: academyName }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [absoluteSiteUrl(VALECODE_ASSETS.light)],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`h-full antialiased ${plusJakartaSans.variable} ${bricolageGrotesque.variable} ${fraunces.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <AuthProvider>
            <ConfirmProvider>
              <PwaProvider>
                <AcademyToaster />
                <GoogleAnalytics />
                <OfflineIndicator />
                <Navbar />
                <a href="#main-content" className="skip-link">Saltar al contenido</a>
                <PrivacyConsentBanner />
                <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col min-h-0 min-w-0 overflow-x-clip outline-none">
                  {children}
                </main>
                <Footer />
                <FloatingWhatsApp />
              </PwaProvider>
            </ConfirmProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
