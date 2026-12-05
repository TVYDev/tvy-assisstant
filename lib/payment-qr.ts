import fs from "fs";
import path from "path";
import { InlineKeyboard, InputFile } from "grammy";

export type PaymentQr = {
  /** Short id used in callback data (`qr:<id>`). Keep it short and stable. */
  id: string;
  /** Button label shown to users. */
  label: string;
  /** Image file name inside `data/`. */
  file: string;
};

/**
 * Payment QR codes, in button order. The first entry is the default: it is
 * the one sent by /qr and the YouTube reminder. To add a bank, drop its image
 * in `data/` and add an entry here. An entry whose file is missing is skipped.
 */
export const PAYMENT_QRS: readonly PaymentQr[] = [
  { id: "aba", label: "ABA", file: "qr-aba.JPG" },
  { id: "htb", label: "Hattha", file: "qr-htb.jpeg" },
  { id: "plb", label: "Phillip", file: "qr-plb.PNG" },
];

export const PAYMENT_QR_CALLBACK_PREFIX = "qr";

function qrPath(qr: PaymentQr): string {
  return path.join(process.cwd(), "data", qr.file);
}

/** QRs whose image file exists, default first. */
export function availablePaymentQrs(
  qrs: readonly PaymentQr[] = PAYMENT_QRS,
  exists: (filePath: string) => boolean = fs.existsSync,
): PaymentQr[] {
  return qrs.filter((qr) => exists(qrPath(qr)));
}

export function defaultPaymentQr(): PaymentQr {
  const qr = availablePaymentQrs()[0];
  if (!qr) throw new Error("No payment QR image found in data/");
  return qr;
}

export function findPaymentQr(id: string): PaymentQr | undefined {
  return availablePaymentQrs().find((qr) => qr.id === id);
}

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

/** MIME type from the file extension, case-insensitive. */
export function paymentQrContentType(qr: PaymentQr): string {
  return CONTENT_TYPES[path.extname(qr.file).toLowerCase()] ?? "image/jpeg";
}

export function paymentQrBytes(qr: PaymentQr): Buffer {
  return fs.readFileSync(qrPath(qr));
}

export function paymentQrFile(qr: PaymentQr): InputFile {
  return new InputFile(fs.readFileSync(qrPath(qr)), qr.file);
}

export function parsePaymentQrCallback(data: string): string | null {
  const prefix = `${PAYMENT_QR_CALLBACK_PREFIX}:`;
  if (!data.startsWith(prefix)) return null;
  const id = data.slice(prefix.length);
  return id || null;
}

/**
 * Buttons to switch between QRs, with the shown one ticked. Returns undefined
 * when there is only one QR, so no keyboard is attached.
 */
export function paymentQrKeyboard(
  currentId: string,
  qrs: readonly PaymentQr[] = availablePaymentQrs(),
  perRow = 3,
): InlineKeyboard | undefined {
  if (qrs.length < 2) return undefined;
  const keyboard = new InlineKeyboard();
  qrs.forEach((qr, index) => {
    if (index > 0 && index % perRow === 0) keyboard.row();
    const label = qr.id === currentId ? `✅ ${qr.label}` : qr.label;
    keyboard.text(label, `${PAYMENT_QR_CALLBACK_PREFIX}:${qr.id}`);
  });
  return keyboard;
}
