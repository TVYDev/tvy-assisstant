import { describe, it, expect } from "vitest";
import {
  PAYMENT_QRS,
  availablePaymentQrs,
  defaultPaymentQr,
  parsePaymentQrCallback,
  paymentQrContentType,
  paymentQrKeyboard,
  type PaymentQr,
} from "../payment-qr";

const QRS: PaymentQr[] = [
  { id: "khqr", label: "KHQR", file: "qr.jpeg" },
  { id: "aba", label: "ABA", file: "qr-aba.jpeg" },
  { id: "acleda", label: "ACLEDA", file: "qr-acleda.jpeg" },
  { id: "wing", label: "Wing", file: "qr-wing.jpeg" },
];

function buttons(keyboard: ReturnType<typeof paymentQrKeyboard>) {
  return keyboard!.inline_keyboard.map((row) =>
    row.map((b) => ({
      text: b.text,
      data: "callback_data" in b ? b.callback_data : undefined,
    })),
  );
}

describe("payment QR registry", () => {
  it("has unique ids that fit in callback data", () => {
    const ids = PAYMENT_QRS.map((qr) => qr.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9_-]+$/);
      expect(`qr:${id}`.length).toBeLessThanOrEqual(64);
    }
  });

  it("uses the first existing image as the default", () => {
    expect(defaultPaymentQr()).toEqual(PAYMENT_QRS[0]);
  });

  it("skips entries whose image file is missing", () => {
    const available = availablePaymentQrs(QRS, (p) => !p.endsWith("qr-aba.jpeg"));
    expect(available.map((qr) => qr.id)).toEqual(["khqr", "acleda", "wing"]);
  });
});

describe("parsePaymentQrCallback", () => {
  it("returns the id for qr callbacks", () => {
    expect(parsePaymentQrCallback("qr:aba")).toBe("aba");
  });

  it("ignores other callbacks and empty ids", () => {
    expect(parsePaymentQrCallback("om:menu")).toBeNull();
    expect(parsePaymentQrCallback("qr:")).toBeNull();
  });
});

describe("paymentQrKeyboard", () => {
  it("attaches no keyboard when there is only one QR", () => {
    expect(paymentQrKeyboard("khqr", QRS.slice(0, 1))).toBeUndefined();
  });

  it("ticks the shown QR and wraps rows", () => {
    expect(buttons(paymentQrKeyboard("aba", QRS))).toEqual([
      [
        { text: "KHQR", data: "qr:khqr" },
        { text: "✅ ABA", data: "qr:aba" },
        { text: "ACLEDA", data: "qr:acleda" },
      ],
      [{ text: "Wing", data: "qr:wing" }],
    ]);
  });
});

describe("paymentQrContentType", () => {
  const qr = (file: string): PaymentQr => ({ id: "x", label: "X", file });

  it("maps extensions case-insensitively", () => {
    expect(paymentQrContentType(qr("qr-aba.JPG"))).toBe("image/jpeg");
    expect(paymentQrContentType(qr("qr-htb.jpeg"))).toBe("image/jpeg");
    expect(paymentQrContentType(qr("qr-plb.PNG"))).toBe("image/png");
  });

  it("falls back to jpeg for unknown extensions", () => {
    expect(paymentQrContentType(qr("qr"))).toBe("image/jpeg");
  });
});
