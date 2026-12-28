export interface QrisMethod {
  id: string;
  name: string;
  merchantId: string;
  qrisInput: string;
}

export interface TransferMethod {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface PaymentMethodsConfig {
  qrisMethods: QrisMethod[];
  transferMethods: TransferMethod[];
}

export const DEFAULT_PAYMENT_METHODS: PaymentMethodsConfig = {
  qrisMethods: [],
  transferMethods: [],
};

export function parsePaymentMethodsJson(
  raw?: string | null,
  _fallbackOwner = "Pemilik Toko"
): PaymentMethodsConfig {
  if (!raw || raw.trim() === "" || raw.trim() === "{}") {
    return {
      qrisMethods: [],
      transferMethods: [],
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PaymentMethodsConfig>;
    const qrisMethods = Array.isArray(parsed.qrisMethods)
      ? parsed.qrisMethods.filter((q) => q && typeof q.name === "string")
      : [];
    const transferMethods = Array.isArray(parsed.transferMethods)
      ? parsed.transferMethods.filter((b) => b && typeof b.bankName === "string")
      : [];
    return { qrisMethods, transferMethods };
  } catch {
    return {
      qrisMethods: [],
      transferMethods: [],
    };
  }
}
