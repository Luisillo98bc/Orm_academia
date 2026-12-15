import Image from "next/image";

export function WhatsAppLogo({ className = "h-5 w-5" }: { className?: string }) {
  return <Image src="/whatsapp-logo.svg" width={48} height={48} alt="" className={`shrink-0 ${className}`} unoptimized />;
}
