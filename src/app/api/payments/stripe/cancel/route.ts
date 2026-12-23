import { NextResponse } from 'next/server';
import { storeService } from '@/lib/storeService';
import { apiError } from '@/lib/apiError';
import { abandonStripeOrder } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** El cliente ha vuelto sin pagar: libera el stock reservado. El id del pedido (UUID) solo lo conoce su navegador. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const orderId = typeof body?.orderId === 'string' ? body.orderId : '';
    if (!UUID.test(orderId)) return NextResponse.json({ error: 'Pedido no válido' }, { status: 400 });

    const order = await storeService.getOrderById(orderId);
    if (!order || order.paymentMethod !== 'STRIPE') {
      return NextResponse.json({ error: 'Pedido no encontrado' }, { status: 404 });
    }
    await abandonStripeOrder(order);
    const status = (await storeService.getOrderById(orderId))?.status;
    return NextResponse.json({ status, paid: status !== 'PENDING' && status !== 'CANCELLED' });
  } catch (error) {
    return apiError(error, 'Error al cancelar el pago');
  }
}
