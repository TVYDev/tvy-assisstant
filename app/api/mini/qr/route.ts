import {
  defaultPaymentQr,
  paymentQrBytes,
  paymentQrContentType,
} from "@/lib/payment-qr";
import { jsonError, sessionFromRequest } from "@/lib/mini-app/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await sessionFromRequest(request);
    const qr = defaultPaymentQr();
    return new Response(new Uint8Array(paymentQrBytes(qr)), {
      headers: {
        "Content-Type": paymentQrContentType(qr),
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
