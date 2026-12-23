'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { ShieldCheck, Truck, ArrowLeft, Lock, Sparkles, CheckCircle2, Tag, X, AlertCircle, CreditCard } from 'lucide-react';
import { useCart, cartLineKey, cartUnitPrice } from '@/lib/cartContext';
import { formatPrice, STRIPE_ORDER_KEY } from '@/lib/utils';
import { useCartTracking } from '@/lib/useCartTracking';

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, subtotal, clearCart, appliedCoupon, discountAmount, applyCoupon, removeCoupon } = useCart();

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  useCartTracking(customerEmail, cart);
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [province, setProvince] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'STRIPE' | 'PAYPAL_ME' | 'BIZUM'>('PAYPAL_ME');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [payConfig, setPayConfig] = useState<{
    stripeEnabled: boolean;
    paypalMeUrl: string | null;
    bizumPhone: string | null;
    freeShippingThreshold: number;
    standardShippingCost: number;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Promo code state
  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponFeedback, setCouponFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((c) => {
        setPayConfig(c);
        setPaymentMethod(c.stripeEnabled ? 'STRIPE' : c.paypalMeUrl ? 'PAYPAL_ME' : 'BIZUM');
      })
      .catch(() => setErrorMsg('No se pudo cargar la configuración de pago. Recarga la página.'));
  }, []);

  // Si el cliente vuelve de Stripe sin pagar (enlace «volver» o botón atrás), se libera el stock que tenía reservado.
  // Devuelve true si resulta que el pedido ya estaba pagado.
  const releaseCardOrder = async (): Promise<boolean> => {
    const orderId = sessionStorage.getItem(STRIPE_ORDER_KEY) || new URLSearchParams(window.location.search).get('cancelado');
    if (!orderId) return false;
    try {
      const res = await fetch('/api/payments/stripe/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      if (res.status >= 500) return false; // se reintenta al volver a pagar; si no, caduca a los 30 minutos
      sessionStorage.removeItem(STRIPE_ORDER_KEY);
      const data = await res.json().catch(() => ({}));
      if (data.paid) {
        router.replace(`/checkout/exito?pedido=${orderId}`);
        return true;
      }
      if (res.ok) {
        setErrorMsg('No se ha completado el pago con tarjeta. Tu cesta sigue aquí: inténtalo de nuevo o elige otro método.');
      }
    } catch {
      // Sin conexión: igual que con un error del servidor.
    }
    return false;
  };

  useEffect(() => {
    void releaseCardOrder();
    // El navegador puede restaurar la página tal como estaba («Redirigiendo...») al pulsar atrás.
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setIsProcessing(false);
      void releaseCardOrder();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const freeShippingThreshold = payConfig?.freeShippingThreshold ?? 40.0;
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const isFreeShipping = discountedSubtotal >= freeShippingThreshold;
  const shippingCost = isFreeShipping ? 0 : payConfig?.standardShippingCost ?? 3.95;
  const totalAmount = Math.max(0, discountedSubtotal + shippingCost);

  // Latest form data submitted with the order.
  const payloadRef = useRef<Record<string, unknown>>({});
  payloadRef.current = {
    customerName,
    customerEmail,
    customerPhone,
    shippingAddress,
    city,
    postalCode,
    province: province || city,
    country: 'España',
    notes,
    couponCode: appliedCoupon?.code || null,
    items: cart.map((item) => ({ productId: item.product.id, variantId: item.variant?.id ?? null, quantity: item.quantity })),
  };

  if (cart.length === 0) {
    return (
      <div className="bg-boho-linen min-h-[70vh] flex items-center justify-center py-16 px-4">
        <div className="text-center max-w-md bg-white p-8 rounded-3xl border border-boho-sand-200 shadow-soft">
          <h2 className="font-serif-boho text-xl font-bold text-boho-charcoal mb-2">
            No tienes productos para tramitar
          </h2>
          <p className="text-xs text-boho-charcoal-muted mb-6">
            Añade al menos una joya artesanal a tu cesta para continuar.
          </p>
          <Link
            href="/catalogo"
            className="inline-block px-6 py-3 bg-boho-terracotta text-white rounded-full text-xs font-semibold"
          >
            Ir al Catálogo
          </Link>
        </div>
      </div>
    );
  }

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;

    setCouponLoading(true);
    setCouponFeedback(null);
    try {
      const res = await applyCoupon(couponInput);
      if (res.success) {
        setCouponFeedback({ type: 'success', message: res.message });
        setCouponInput('');
      } else {
        setCouponFeedback({ type: 'error', message: res.message });
      }
    } finally {
      setCouponLoading(false);
    }
  };

  const finishOrder = (orderNumber: string, method: 'PAYPAL_ME' | 'BIZUM') => {
    clearCart();
    router.push(
      `/checkout/exito?orderNumber=${encodeURIComponent(orderNumber)}&email=${encodeURIComponent(customerEmail)}&method=${method}`
    );
  };

  const postJson = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Ocurrió un error al procesar el pago.');
    return data;
  };

  // Tarjeta: el servidor crea el pedido y el cliente paga en la página de Stripe. La cesta se vacía al confirmarse.
  const handleCardOrder = async () => {
    setIsProcessing(true);
    setErrorMsg('');
    try {
      if (sessionStorage.getItem(STRIPE_ORDER_KEY) && (await releaseCardOrder())) return;
      setErrorMsg('');
      const data = await postJson('/api/payments/stripe/create', payloadRef.current);
      sessionStorage.setItem(STRIPE_ORDER_KEY, data.orderId);
      window.location.assign(data.url);
    } catch (err: any) {
      setErrorMsg(err.message);
      setIsProcessing(false);
    }
  };

  // Manual payments (PayPal.Me / Bizum): the order is created as PENDING; the shop confirms it once the money arrives.
  const handleManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentMethod === 'STRIPE') return handleCardOrder();
    setIsProcessing(true);
    setErrorMsg('');
    try {
      const data = await postJson('/api/orders', { ...payloadRef.current, paymentMethod });
      finishOrder(data.orderNumber, paymentMethod);
    } catch (err: any) {
      setErrorMsg(err.message);
      setIsProcessing(false);
    }
  };

  return (
    <div className="bg-boho-linen min-h-screen py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Breadcrumb / Back */}
        <div className="mb-6">
          <Link
            href="/carrito"
            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-boho-charcoal-muted hover:text-boho-terracotta transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver a la cesta</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          
          {/* Form Column */}
          <form ref={formRef} onSubmit={handleManualOrder} className="lg:col-span-7 space-y-8">
            
            {/* Step 1: Datos de Contacto & Envío */}
            <div className="bg-white p-6 sm:p-8 rounded-3xl border border-boho-sand-200 shadow-soft space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-boho-sand-200">
                <h2 className="font-serif-boho text-xl font-bold text-boho-charcoal flex items-center space-x-2">
                  <span className="w-6 h-6 rounded-full bg-boho-terracotta text-white text-xs flex items-center justify-center font-sans">
                    1
                  </span>
                  <span>Datos de Envío & Entrega</span>
                </h2>
                <span className="text-[11px] text-boho-charcoal-muted">* Campos obligatorios</span>
              </div>

              {errorMsg && (
                <div className="p-3.5 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                    Nombre Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="María Carmen Pérez"
                    className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                    Correo Electrónico (para confirmación) *
                  </label>
                  <input
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="maria@ejemplo.com"
                    className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                    Teléfono (para la agencia de transporte)
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+34 600 000 000"
                    className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                    Dirección Completa *
                  </label>
                  <input
                    type="text"
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Calle Mayor 12, 3º B"
                    className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                    Ciudad *
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Albacete"
                    className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                    Código Postal *
                  </label>
                  <input
                    type="text"
                    required
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="02001"
                    className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                    Provincia
                  </label>
                  <input
                    type="text"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    placeholder="Albacete"
                    className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-boho-charcoal mb-1">
                  Notas de entrega (opcional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Dejar en portería si no estoy, tocar el timbre 2 veces..."
                  className="w-full px-3.5 py-2.5 text-xs bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                />
              </div>
            </div>

            {/* Step 2: Método de Pago */}
            <div className="bg-white p-6 sm:p-8 rounded-3xl border border-boho-sand-200 shadow-soft space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-boho-sand-200">
                <h2 className="font-serif-boho text-xl font-bold text-boho-charcoal flex items-center space-x-2">
                  <span className="w-6 h-6 rounded-full bg-boho-terracotta text-white text-xs flex items-center justify-center font-sans">
                    2
                  </span>
                  <span>Método de Pago</span>
                </h2>
                <div className="flex items-center space-x-1 text-boho-sage text-[11px] font-semibold">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Pago Seguro</span>
                </div>
              </div>

              {!payConfig?.stripeEnabled && !payConfig?.bizumPhone && !payConfig?.paypalMeUrl && (
                <div className="p-4 bg-amber-50 text-amber-800 text-xs rounded-2xl border border-amber-200">
                  Los métodos de pago están en mantenimiento. Por favor, inténtalo más tarde o escríbenos a nuestro contacto.
                </div>
              )}

              <div className="space-y-3">
                {payConfig?.stripeEnabled && (
                  <label
                    className={`flex items-center justify-between p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                      paymentMethod === 'STRIPE'
                        ? 'border-boho-terracotta bg-boho-sand-50/80 shadow-soft'
                        : 'border-boho-sand-300 hover:border-boho-sand-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'STRIPE'}
                        onChange={() => setPaymentMethod('STRIPE')}
                        className="text-boho-terracotta focus:ring-boho-terracotta"
                      />
                      <div>
                        <span className="font-bold text-xs text-boho-charcoal block">Tarjeta</span>
                        <span className="text-[11px] text-boho-charcoal-muted">
                          Paga con tarjeta en la página segura de Stripe. Confirmación inmediata.
                        </span>
                      </div>
                    </div>
                    <CreditCard className="w-5 h-5 text-boho-terracotta" aria-hidden="true" />
                  </label>
                )}

                {payConfig?.paypalMeUrl && (
                  <label
                    onClick={() => setPaymentMethod('PAYPAL_ME')}
                    className={`flex items-center justify-between p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                      paymentMethod === 'PAYPAL_ME'
                        ? 'border-boho-terracotta bg-boho-sand-50/80 shadow-soft'
                        : 'border-boho-sand-300 hover:border-boho-sand-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'PAYPAL_ME'}
                        onChange={() => setPaymentMethod('PAYPAL_ME')}
                        className="text-boho-terracotta focus:ring-boho-terracotta"
                      />
                      <div>
                        <span className="font-bold text-xs text-boho-charcoal block">{payConfig.stripeEnabled ? 'PayPal' : 'PayPal / Tarjeta'}</span>
                        <span className="text-[11px] text-boho-charcoal-muted">
                          Pago directo y seguro mediante PayPal.Me{payConfig.stripeEnabled ? '' : ' (con saldo PayPal o tarjeta)'}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-[#003087]">
                      Pay<span className="text-[#0079C1]">Pal</span>
                    </span>
                  </label>
                )}

                {payConfig?.bizumPhone && (
                  <label
                    onClick={() => setPaymentMethod('BIZUM')}
                    className={`flex items-center justify-between p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                      paymentMethod === 'BIZUM'
                        ? 'border-boho-terracotta bg-boho-sand-50/80 shadow-soft'
                        : 'border-boho-sand-300 hover:border-boho-sand-400 bg-white'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'BIZUM'}
                        onChange={() => setPaymentMethod('BIZUM')}
                        className="text-boho-terracotta focus:ring-boho-terracotta"
                      />
                      <div>
                        <span className="font-bold text-xs text-boho-charcoal block">Bizum</span>
                        <span className="text-[11px] text-boho-charcoal-muted">
                          Haz el pedido y envía el importe por Bizum. Lo preparamos en cuanto lo recibimos.
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-white bg-[#0aa5b7] px-2.5 py-1 rounded-lg">
                      bizum
                    </span>
                  </label>
                )}
              </div>

              <div className="pt-4">
                {((paymentMethod === 'STRIPE' && payConfig?.stripeEnabled) || (paymentMethod === 'BIZUM' && payConfig?.bizumPhone) || (paymentMethod === 'PAYPAL_ME' && payConfig?.paypalMeUrl)) && (
                  <button
                    type="submit"
                    disabled={isProcessing}
                    className="w-full py-4 px-6 bg-boho-terracotta hover:bg-boho-terracotta-600 text-white rounded-full font-bold text-sm shadow-md flex items-center justify-center space-x-2 transition-all disabled:opacity-50"
                  >
                    <span>
                      {paymentMethod === 'STRIPE'
                        ? isProcessing
                          ? 'Redirigiendo al pago seguro...'
                          : `Pagar ${formatPrice(totalAmount)} con tarjeta`
                        : isProcessing
                        ? 'Creando pedido...'
                        : `Hacer pedido (${formatPrice(totalAmount)}) y pagar por ${paymentMethod === 'BIZUM' ? 'Bizum' : 'PayPal'}`}
                    </span>
                  </button>
                )}
              </div>
            </div>

          </form>

          {/* Right Column: Order Items Summary */}
          <div className="lg:col-span-5 bg-white p-6 sm:p-8 rounded-3xl border border-boho-sand-200 shadow-soft space-y-6">
            <h3 className="font-serif-boho text-lg font-bold text-boho-charcoal pb-3 border-b border-boho-sand-200">
              Tu Pedido ({cart.reduce((s, i) => s + i.quantity, 0)} artículos)
            </h3>

            {/* Products preview */}
            <div className="space-y-3 divide-y divide-boho-sand-100 max-h-80 overflow-y-auto pr-1">
              {cart.map((item) => (
                <div key={cartLineKey(item)} className="pt-3 first:pt-0 flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-3">
                    <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-boho-sand-100 shrink-0 border border-boho-sand-200">
                      <Image
                        src={item.variant?.image || item.product.images[0] || 'https://images.unsplash.com/photo-1630019852942-f89202989a59?w=800&auto=format&fit=crop&q=80'}
                        alt={item.product.name}
                        fill
                        className="object-cover"
                      />
                    </div>
                    <div>
                      <h4 className="font-medium text-xs text-boho-charcoal line-clamp-1">
                        {item.product.name}
                      </h4>
                      {item.variant && (
                        <p className="text-[11px] font-medium text-boho-terracotta line-clamp-1">{item.variant.label}</p>
                      )}
                      <p className="text-[11px] text-boho-charcoal-muted">
                        Cant: {item.quantity} x {formatPrice(cartUnitPrice(item))}
                      </p>
                    </div>
                  </div>

                  <span className="font-bold text-xs text-boho-charcoal">
                    {formatPrice(cartUnitPrice(item) * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            {/* Promo Code Box */}
            <div className="pt-4 border-t border-boho-sand-200">
              {appliedCoupon ? (
                <div className="flex items-center justify-between p-3.5 bg-emerald-50/90 border border-emerald-200 rounded-2xl">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Tag className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-emerald-900 block">
                        Cupón {appliedCoupon.code} aplicado
                      </span>
                      <span className="text-[11px] text-emerald-700">
                        {appliedCoupon.discountType === 'PERCENTAGE'
                          ? `${appliedCoupon.discountValue}% de descuento`
                          : `${formatPrice(appliedCoupon.discountValue)} de descuento directo`}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      removeCoupon();
                      setCouponFeedback(null);
                    }}
                    className="p-1.5 hover:bg-emerald-200/60 rounded-xl text-emerald-800 transition-colors"
                    title="Eliminar cupón"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <form onSubmit={handleApplyCoupon} className="space-y-2">
                  <label className="block text-xs font-semibold text-boho-charcoal">
                    ¿Tienes un código de descuento?
                  </label>
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Ej. BOHO10"
                      className="flex-1 px-3.5 py-2 text-xs uppercase font-mono tracking-wider bg-boho-sand-50 border border-boho-sand-300 rounded-xl focus:outline-none focus:border-boho-terracotta"
                    />
                    <button
                      type="submit"
                      disabled={couponLoading || !couponInput.trim()}
                      className="px-4 py-2 bg-boho-charcoal hover:bg-boho-charcoal/90 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50 shrink-0"
                    >
                      {couponLoading ? 'Aplicando...' : 'Aplicar'}
                    </button>
                  </div>
                  {couponFeedback && (
                    <div className={`flex items-center space-x-1.5 text-[11px] p-2 rounded-xl ${
                      couponFeedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-red-50 text-red-700'
                    }`}>
                      {couponFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{couponFeedback.message}</span>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Calculations */}
            <div className="pt-4 border-t border-boho-sand-200 space-y-2 text-xs">
              <div className="flex justify-between text-boho-charcoal-muted">
                <span>Subtotal</span>
                <span className="font-semibold text-boho-charcoal">{formatPrice(subtotal)}</span>
              </div>

              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Descuento ({appliedCoupon?.code})</span>
                  <span>-{formatPrice(discountAmount)}</span>
                </div>
              )}

              <div className="flex justify-between text-boho-charcoal-muted">
                <span>Envío</span>
                <span>
                  {isFreeShipping ? (
                    <span className="text-boho-sage font-bold uppercase text-[11px]">Gratis</span>
                  ) : (
                    formatPrice(shippingCost)
                  )}
                </span>
              </div>
              <div className="pt-3 border-t border-boho-sand-200 flex justify-between text-base font-bold text-boho-charcoal">
                <span>Total a pagar</span>
                <span className="text-boho-terracotta">{formatPrice(totalAmount)}</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-boho-sand-100/70 space-y-2 text-[11px] text-boho-charcoal-muted">
              <div className="flex items-center space-x-2 font-medium text-boho-charcoal">
                <Sparkles className="w-4 h-4 text-boho-gold shrink-0" />
                <span>Empaquetado Artesanal Incluido</span>
              </div>
              <p>Cada pieza se envía en saquito de lino protegido con tarjetita y envoltorio para regalo.</p>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
