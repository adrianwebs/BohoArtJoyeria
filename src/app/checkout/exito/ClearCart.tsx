'use client';

import { useEffect } from 'react';
import { useCart } from '@/lib/cartContext';
import { STRIPE_ORDER_KEY } from '@/lib/utils';

/** Vacía la cesta cuando el pago con tarjeta está confirmado (se conserva si el cliente vuelve sin pagar). */
export default function ClearCart() {
  const { cart, clearCart } = useCart();
  useEffect(() => {
    sessionStorage.removeItem(STRIPE_ORDER_KEY);
    // Depende de `cart` porque la cesta se carga de localStorage después del primer render.
    if (cart.length > 0) clearCart();
  }, [cart, clearCart]);
  return null;
}
