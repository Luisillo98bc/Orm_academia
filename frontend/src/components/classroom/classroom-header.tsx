import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function ClassroomHeader({ title, subtitle, backHref, backLabel, backScroll, imageSrc, children }: {
  title: string;
  subtitle?: string;
  backHref: string;
  backLabel: string;
  backScroll?: boolean;
  imageSrc?: string;
  children?: ReactNode;
}) {
  return (
    <header className="relative isolate overflow-hidden bg-brand-ink px-5 py-4 text-white sm:px-8 sm:py-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_100%_0%,#176874_0%,transparent_65%)]" />
      {imageSrc && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-1/2 mask-[linear-gradient(to_right,transparent,#000)] opacity-25 sm:block">
          <Image src={imageSrc} alt="" fill unoptimized className="object-cover" />
        </div>
      )}
      <Link href={backHref} scroll={backScroll} className="-ml-1 inline-flex min-h-10 items-center gap-2 rounded-md px-1 text-sm font-medium text-teal-100 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <ArrowLeft className="size-4" aria-hidden="true" />{backLabel}
      </Link>
      <div className="mt-2 grid items-end gap-3 sm:mt-3 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-8">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          {subtitle && <p className="mt-1.5 break-words text-sm leading-relaxed text-slate-200 sm:mt-2 sm:text-base">{subtitle}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}
