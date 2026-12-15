export const CULQI_WALLET_LABELS = {
  YAPE_ONLINE: "Yape con código",
  PLIN_QR: "Plin y billeteras por QR",
};

export type CulqiWalletMethod = keyof typeof CULQI_WALLET_LABELS;

export function isCulqiWallet(method?: string): method is CulqiWalletMethod {
  return method === "YAPE_ONLINE" || method === "PLIN_QR";
}
