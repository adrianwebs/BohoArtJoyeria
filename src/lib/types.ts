export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  image?: string | null;
  sortOrder: number;
  isActive?: boolean;
  productCount?: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription?: string | null;
  price: number;
  comparePrice?: number | null;
  costPrice?: number | null;
  stock: number;
  sku?: string | null;
  materials?: string | null;
  dimensions?: string | null;
  weightGrams?: number | null;
  images: string[]; // parsed array of URLs
  isFeatured: boolean;
  isActive: boolean;
  categoryId: string;
  category?: Category;
  createdAt: string;
  rating?: number;
  reviewCount?: number;
  /** True when the product has active variants (price/stock then depend on the chosen combination). */
  hasVariants?: boolean;
  /** Only loaded on the detail page and admin: active (public) or all (admin) combinations. */
  variants?: ProductVariant[];
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  productImage?: string | null;
  unitPrice: number;
  quantity: number;
  variantId?: string | null;
  variantLabel?: string | null;
}

export type OrderStatus = 'PENDING' | 'PAID' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  shippingAddress: string;
  city: string;
  postalCode: string;
  province: string;
  country: string;
  subtotal: number;
  discountAmount?: number;
  couponCode?: string | null;
  shippingCost: number;
  totalAmount: number;
  status: OrderStatus;
  paymentMethod: string;
  paypalOrderId?: string | null;
  stripeSessionId?: string | null;
  trackingNumber?: string | null;
  notes?: string | null;
  createdAt: string;
  items: OrderItem[];
}

export interface Review {
  id: string;
  productId: string;
  productName?: string;
  authorName: string;
  authorEmail: string;
  rating: number;
  title?: string | null;
  comment: string;
  isApproved: boolean;
  isVerifiedBuyer: boolean;
  createdAt: string;
}

export interface StoreSetting {
  id: string;
  storeName: string;
  announcementText: string;
  freeShippingThreshold: number;
  standardShippingCost: number;
  paypalClientId?: string | null;
  contactEmail: string;
  instagramUrl: string;
  bizumPhone?: string | null;
  paypalMeUrl?: string | null;
  maintenanceMode: boolean;
  maintenanceAllowedIps: string;
  maintenanceTitle?: string;
  maintenanceMessage?: string;
}

export interface CartVariant {
  id: string;
  label: string;
  price: number;
  stock: number;
  image?: string | null;
}

export interface CartItem {
  product: Product;
  variant?: CartVariant | null;
  quantity: number;
}

export type AttributeGroupType = 'select' | 'color' | 'radio';

export interface AttributeValue {
  id: string;
  groupId: string;
  name: string;
  hex?: string | null;
  isMulticolor: boolean;
  sortOrder: number;
}

export interface AttributeGroup {
  id: string;
  name: string;
  type: AttributeGroupType;
  sortOrder: number;
  values: AttributeValue[];
}

export interface VariantValue extends AttributeValue {
  groupName: string;
  groupType: AttributeGroupType;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku?: string | null;
  /** Final unit price (own price, or product price + adjustment). */
  price: number;
  /** Own price set by the admin; null = derived from the product price. */
  priceOverride?: number | null;
  priceAdjustment: number;
  stock: number;
  image?: string | null;
  isActive: boolean;
  sortOrder: number;
  values: VariantValue[];
  /** "Color: Rojo · Talla: M" */
  label: string;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'CUSTOMER';
}

export type CollectionStatus = 'live' | 'scheduled' | 'ended' | 'inactive';

export interface Collection {
  id: string;
  name: string;
  slug: string;
  tagline?: string | null;
  description?: string | null;
  heroImage?: string | null;
  /** Hero image, or the first active product image as a fallback (public listings). */
  coverImage?: string | null;
  accentColor: string;
  startsAt?: string | null; // original configured dates (ISO)
  endsAt?: string | null;
  repeatYearly: boolean;
  isActive: boolean;
  showOnHome: boolean;
  sortOrder: number;
  status: CollectionStatus;
  /** Effective window for the current/next occurrence (differs from startsAt/endsAt when repeatYearly). */
  windowStart?: string | null;
  windowEnd?: string | null;
  productCount?: number;
  productIds?: string[];
  products?: Product[];
}

export type DiscountType = 'PERCENTAGE' | 'FIXED';

export interface Coupon {
  id: string;
  code: string;
  description?: string | null;
  discountType: DiscountType;
  discountValue: number;
  minOrderAmount?: number | null;
  maxUses?: number | null;
  usedCount: number;
  expiresAt?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface CouponValidationResult {
  valid: boolean;
  message: string;
  coupon?: Coupon;
  discountAmount?: number;
}
