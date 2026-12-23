import { NextResponse } from 'next/server';
import { storeService } from '@/lib/storeService';
import { apiError } from '@/lib/apiError';
import { parseOrderInput, toCreateOrder } from '@/lib/orderInput';
import { createCheckoutSession, isStripeConfigured, sweepStaleStripeOrders } from '@/lib/stripe';
import { appBaseUrl } from '@/lib/workshopApi';

export const dynamic = 'force-dynamic';

/** Crea el pedido PENDING (precios del servidor, stock reservado) y devuelve la URL de pago de Stripe. */
export async function POST(req: Request) {
  try {
    if (!isStripeConfigured()) {
      return NextResponse.json({ error: 'El pago con tarjeta no está disponible ahora mismo' }, { status: 503 });
    }
    const parsed = parseOrderInput(await req.json());
    if (typeof parsed === 'string') return NextResponse.json({ error: parsed }, { status: 400 });

    await sweepStaleStripeOrders();

    const order = await storeService.createOrder(toCreateOrder(parsed, { status: 'PENDING', paymentMethod: 'STRIPE' }));
    const url = await createCheckoutSession(order, appBaseUrl(req));
    return NextResponse.json({ url, orderId: order.id }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Error al iniciar el pago con tarjeta');
  }
}
