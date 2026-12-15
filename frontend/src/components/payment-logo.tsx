import Image from "next/image";

const paymentLogos = {
  YAPE: "/payment/yape.png",
  PLIN: "/payment/plin.png",
  EFECTIVO: "/payment/cash.svg",
};

export type PaymentMethod = keyof typeof paymentLogos;

export function PaymentLogo({ method }: { method: PaymentMethod }) {
  return (
    <Image
      src={paymentLogos[method]}
      alt=""
      width={32}
      height={32}
      className="size-8 shrink-0 object-contain"
    />
  );
}
