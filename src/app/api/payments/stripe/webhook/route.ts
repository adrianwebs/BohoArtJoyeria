import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { applySession, getStripe } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

/** Webhook de Stripe. Solo se actúa si la firma es válida; un 500 hace que Stripe lo reintente. */
export async function POST(req: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return NextResponse.json({ error: 'Stripe no configurado' }, { status: 503 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature') || '', secret);
  } catch {
    console.warn('Stripe: notificación con firma no válida');
    return NextResponse.json({ error: 'Firma no válida' }, { status: 400 });
  }

  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.expired') {
      await applySession(event.data.object);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error(`Stripe: error procesando ${event.type} (${event.id})`, error);
    return NextResponse.json({ error: 'Error procesando la notificación' }, { status: 500 });
  }
}
