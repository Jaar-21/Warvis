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
  qrisMethods: [
    {
      id: "qris-default",
      name: "QRIS Toko",
      merchantId: "ID102030405060",
      qrisInput: "",
    },
  ],
  transferMethods: [
    {
      id: "bank-bca",
      bankName: "BCA",
      accountNumber: "8820 4419 10",
      accountHolder: "Pemilik Toko",
    },
    {
      id: "bank-bri",
      bankName: "BRI",
      accountNumber: "0041 0100 8821 50",
      accountHolder: "Pemilik Toko",
    },
    {
      id: "bank-mandiri",
      bankName: "Mandiri",
      accountNumber: "1480 0192 8411 2",
      accountHolder: "Pemilik Toko",
    },
  ],
};

export function parsePaymentMethodsJson(
  raw?: string | null,
  fallbackOwner = "Pemilik Toko"
): PaymentMethodsConfig {
  if (!raw || raw.trim() === "" || raw.trim() === "{}") {
    return {
      qrisMethods: DEFAULT_PAYMENT_METHODS.qrisMethods.map((q) => ({ ...q })),
      transferMethods: DEFAULT_PAYMENT_METHODS.transferMethods.map((b) => ({
        ...b,
        accountHolder: fallbackOwner,
      })),
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PaymentMethodsConfig>;
    const qrisMethods = Array.isArray(parsed.qrisMethods)
      ? parsed.qrisMethods.filter((q) => q && typeof q.name === "string")
      : DEFAULT_PAYMENT_METHODS.qrisMethods;
    const transferMethods = Array.isArray(parsed.transferMethods)
      ? parsed.transferMethods.filter((b) => b && typeof b.bankName === "string")
      : DEFAULT_PAYMENT_METHODS.transferMethods.map((b) => ({
          ...b,
          accountHolder: fallbackOwner,
        }));
    return { qrisMethods, transferMethods };
  } catch {
    return {
      qrisMethods: DEFAULT_PAYMENT_METHODS.qrisMethods.map((q) => ({ ...q })),
      transferMethods: DEFAULT_PAYMENT_METHODS.transferMethods.map((b) => ({
        ...b,
        accountHolder: fallbackOwner,
      })),
    };
  }
}
