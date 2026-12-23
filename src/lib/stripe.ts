// Stripe Checkout (tarjeta) para pedidos de la tienda. Credenciales solo por variables de entorno:
// STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET. La tarjeta se introduce en la página de Stripe, nunca en la tienda.
import Stripe from 'stripe';
import { storeService, StoreError } from './storeService';
import { sendOrderReceivedEmails, sendMail, layout, esc } from './mailer';
import { markCartOrdered } from './marketing';
import { formatPrice } from './utils';
import type { Order } from './types';

/** Stripe exige un mínimo de 30 minutos; el margen cubre la latencia y los desfases de reloj. */
const SESSION_MINUTES = 31;
const MIN_AMOUNT_CENTS = 50;

let client: Stripe | null = null;

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!client) client = new Stripe(key);
  return client;
}

/** En producción no se ofrece la tarjeta sin el secreto del webhook: es lo que confirma los pagos. */
export const isStripeConfigured = () =>
  Boolean(process.env.STRIPE_SECRET_KEY && (process.env.STRIPE_WEBHOOK_SECRET || process.env.NODE_ENV !== 'production'));

const toCents = (eur: number) => Math.round(eur * 100);

/** Crea la página de pago de un pedido PENDING. Si Stripe falla, cancela el pedido y devuelve el stock. */
export async function createCheckoutSession(order: Order, baseUrl: string): Promise<string> {
  const stripe = getStripe();
  if (!stripe) throw new StoreError('El pago con tarjeta no está disponible ahora mismo', 503);

  const cents = toCents(order.totalAmount);
  try {
    if (cents < MIN_AMOUNT_CENTS) throw new StoreError('El importe mínimo para pagar con tarjeta es 0,50 €', 400);
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        allowed_payment_method_types: ['card'], // incluye Apple Pay / Google Pay; sin métodos de confirmación diferida
        locale: 'es',
        client_reference_id: order.id,
        customer_email: order.customerEmail,
        metadata: { orderId: order.id, orderNumber: order.orderNumber },
        payment_intent_data: {
          description: `Pedido ${order.orderNumber}`,
          metadata: { orderId: order.id, orderNumber: order.orderNumber },
        },
        // Una sola línea con el total calculado por el servidor (ya incluye descuento y envío).
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'eur',
              unit_amount: cents,
              product_data: {
                name: `Pedido ${order.orderNumber}`,
                description: order.items
                  .map((i) => `${i.quantity} × ${i.productName}${i.variantLabel ? ` (${i.variantLabel})` : ''}`)
                  .join(', ')
                  .slice(0, 500),
              },
            },
          },
        ],
        expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
        success_url: `${baseUrl}/checkout/exito?pedido=${order.id}`,
        cancel_url: `${baseUrl}/checkout?cancelado=${order.id}`,
      },
      { idempotencyKey: `checkout-${order.id}` }
    );
    if (!session.url) throw new Error('Stripe no ha devuelto la URL de pago');
    await storeService.setStripeSession(order.id, session.id);
    return session.url;
  } catch (err) {
    await storeService.cancelUnpaidStripeOrder(order.id);
    if (err instanceof StoreError) throw err;
    console.error(`Stripe: no se pudo iniciar el pago de ${order.orderNumber}`, err);
    throw new StoreError('No se pudo iniciar el pago con tarjeta. Inténtalo de nuevo.', 502);
  }
}

async function alertShop(order: Order, title: string, text: string) {
  console.error(`Stripe: ${order.orderNumber}: ${text}`);
  const settings = await storeService.getSettings();
  await sendMail(
    process.env.ORDER_NOTIFY_EMAIL || settings.contactEmail,
    `REVISAR pedido ${order.orderNumber}`,
    layout(title, `<p>Pedido <b>${esc(order.orderNumber)}</b>: ${esc(text)}</p>`)
  );
}

/** Aplica al pedido el estado de una sesión de Stripe. Idempotente: se puede llamar varias veces con la misma. */
export async function applySession(session: Stripe.Checkout.Session): Promise<void> {
  const orderId = session.metadata?.orderId;
  if (!orderId) return; // sesión ajena a la tienda
  const order = await storeService.getOrderById(orderId);
  if (!order || order.paymentMethod !== 'STRIPE') {
    console.error(`Stripe: sesión ${session.id} sin pedido asociado`);
    return;
  }

  if (session.status === 'expired') {
    await storeService.cancelUnpaidStripeOrder(order.id);
    return;
  }
  if (session.status !== 'complete' || session.payment_status !== 'paid') return;

  if (session.currency !== 'eur' || session.amount_total !== toCents(order.totalAmount)) {
    const text = `Stripe ha cobrado ${session.amount_total} céntimos (${session.currency}) y el pedido suma ${formatPrice(order.totalAmount)}. Sesión ${session.id}.`;
    if (await storeService.addOrderNoteOnce(order.id, `REVISAR: ${text}`)) await alertShop(order, 'Importe distinto', text);
    return;
  }

  const paid = await storeService.markStripeOrderPaid(order.id);
  if (paid) {
    await markCartOrdered(paid.customerEmail);
    const settings = await storeService.getSettings();
    void sendOrderReceivedEmails(paid, { notifyEmail: process.env.ORDER_NOTIFY_EMAIL || settings.contactEmail });
    return;
  }

  // Cobrado, pero el pedido ya estaba cancelado (p. ej. a mano desde el admin): hay que reembolsar o rehacerlo.
  const current = await storeService.getOrderById(order.id);
  if (current?.status === 'CANCELLED') {
    const text = `Se ha cobrado con tarjeta un pedido ya cancelado (sesión ${session.id}). Reembólsalo en Stripe o prepáralo de nuevo.`;
    if (await storeService.addOrderNoteOnce(order.id, `REVISAR: ${text}`)) await alertShop(order, 'Pago de un pedido cancelado', text);
  }
}

/** Consulta a Stripe un pedido pendiente y lo pone al día (por si el webhook tarda o se pierde). */
export async function syncStripeOrder(order: Order): Promise<void> {
  const stripe = getStripe();
  if (!stripe || order.paymentMethod !== 'STRIPE' || order.status !== 'PENDING' || !order.stripeSessionId) return;
  await applySession(await stripe.checkout.sessions.retrieve(order.stripeSessionId));
}

/**
 * Cierra el pago de un pedido pendiente y devuelve el stock. Primero se caduca la sesión en Stripe, de modo que
 * nadie pueda pagar un pedido cancelado; si ya estaba pagada, el pedido se marca como pagado.
 */
export async function abandonStripeOrder(order: Order): Promise<void> {
  const stripe = getStripe();
  if (!stripe || order.paymentMethod !== 'STRIPE' || order.status !== 'PENDING' || !order.stripeSessionId) return;
  let session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
  if (session.status === 'open') {
    try {
      session = await stripe.checkout.sessions.expire(session.id);
    } catch {
      session = await stripe.checkout.sessions.retrieve(session.id); // se pagó o caducó entre medias
    }
  }
  await applySession(session);
}

/** Repasa pedidos con tarjeta que siguen pendientes pasada su caducidad (webhook perdido). */
export async function sweepStaleStripeOrders(): Promise<void> {
  const stale = await storeService.getStaleStripeOrders(new Date(Date.now() - (SESSION_MINUTES + 5) * 60_000));
  for (const o of stale) {
    try {
      if (o.stripeSessionId) await syncStripeOrder(o);
      else await storeService.cancelUnpaidStripeOrder(o.id); // nunca llegó a abrirse el pago
    } catch (e) {
      console.error(`Stripe: no se pudo revisar ${o.orderNumber}`, e);
    }
  }
}
