// ── Core domain types matching the backend API ──────────────────────────────

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: "customer" | "supplier" | "admin";
  is_active: boolean;
  /** Returned by GET /auth/me (auth_service.get_user); optional for older payloads. */
  phone?: string | null;
  created_at?: string;
}

export interface Organization {
  id: number;
  display_name: string;
  legal_name: string;
  status: "active" | "suspended";
  credit_limit_minor: number;
}

export interface CreditAllocation {
  id: number;
  amount_minor: number;
  available_minor: number;
  allocated_minor: number;
  expires_at: string | null;
  status: "active" | "exhausted" | "expired";
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  icon: string | null;
  parent_id: number | null;
  product_count: number;
  /** Real catalogue image under this category (storefront taxonomy); optional. */
  image_url?: string | null;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  description: string;
  price_minor: number | null;
  purchasable: boolean;
  price_status?: "verified" | "pending";
  original_price_minor?: number;  // if set and > price_minor, shows discount badge
  image_url?: string;
  category?: Category;
  brand?: string;
  rating?: number;
  review_count?: number;
  stock?: number;
  sku?: string;
  specifications?: ProductSpecs;
  master_product_id?: number | null; // catalog identity (organization RFQ)
  variant_count?: number;
  variant_labels?: string[];
  availability?: "purchasable" | "quote" | "no_offer" | "coming_soon"; // coming_soon: backend storefront_service (category not yet open for sale)
  family_slug?: string | null;
  price_from?: boolean;
  /** Latest known supplier/list price (IRR) with its date — informational, never a sale price. */
  list_price_minor?: number | null;
  list_price_at?: string | null;
  /** Bulk/B2B item: organizational purchasing only. */
  org_only?: boolean;
  allowed_channels?:string[];supply_channel?:string;
}

export interface ProductSpecs {
  groups: { title: string; items: { label: string; value: string }[] }[];
  source: { url: string; type: string; retrieved_at?: string; note?: string };
}

export interface CartItem {
  product_id: number;
  slug?: string;
  title_fa: string;
  sku: string;
  unit_price_minor: number;
  quantity: number;
  quantity_available?: number;
  line_total_minor: number;
  image_emoji: string;
  image_url?: string | null;
}

export interface Cart {
  cart_id?: number;
  item_count: number;
  subtotal_minor: number;
  subtotal: string;
  shipping_fee_minor: number;
  shipping_fee: string;
  total_minor?: number;
  total?: string;
  currency: string;
  items: CartItem[];
  /** Which shopping mode's cart this is (backend 0084); absent on an old backend. */
  shopping_mode?: "personal" | "staff" | "org";
  /** false when the user may not use this mode: the cart is read-only and checkout is refused. */
  mode_access?: { allowed: boolean; reason: string | null };
}

export interface CheckoutQuote {
  recurring_discount_minor?: number;
  /** Discount code «کد تخفیف» (backend 0097): true only when DISCOUNT_CODES_ENABLED is on and the cart is personal. */
  discount_codes_enabled?: boolean;
  /** The applied code and what it is worth now; `issue` set means it no longer applies (checkout will refuse). */
  discount_code?: { id: number; code: string; discount_minor: number; issue: string | null; issue_message: string | null } | null;
  code_discount_minor?: number;
  group_discount?: { percent_bps: number; member_id: number } | null;
  /** 60Coin redemption applied to this quote (server-validated). */
  redeem_coins?: number;
  redeem_discount_minor?: number;
  cart: {
    item_count: number;
    subtotal: string;
    subtotal_minor: number;
    /** Merchandise subtotal before any 60Coin/recurring discount. */
    gross_subtotal_minor?: number;
    shipping_fee: string;
    shipping_fee_minor: number;
    total: string;
    total_minor: number;
  };
  currency: string;
  taxable_base_minor: number;
  tax_rate_bps: number;
  tax_minor: number;
  tax: string;
  has_organization_credit: boolean;
  organization: { id: number; display_name: string } | null;
  allocation: { id: number; reference: string | null; expires_at: string | null; category_slugs: string[] | null } | null; // backend quote_service
  eligible_credit: string;
  eligible_credit_minor: number;
  credit_to_use: string;
  credit_to_use_minor: number;
  cash_due: string;
  cash_due_minor: number;
  final_payable: string;
  final_payable_minor: number;
  payment_method: "card" | "credit" | "split";
  restrictions: { code: string; message: string }[];
}

export interface Order {
  id: number;
  order_number: string;
  status: "pending" | "paid" | "fulfilling" | "delivered" | "cancelled" | "refunded"; // backend orders.status CHECK (0001/0024)
  subtotal_minor: number;
  shipping_fee_minor: number;
  tax_minor: number;
  tax?: string;
  total: string;
  total_minor: number;
  credit_minor: number;
  cash_minor: number;
  currency: string;
  placed_at: string;
  shipping_address?: Address;
  items: OrderItem[];
  shopping_mode?: "personal" | "staff" | "org";
  welfare_minor?: number;
  redeem_coins?: number;
  redeem_discount_minor?: number;
}

/** Result of a customer cancellation (backend order_cancellation_service). Amounts are IRR minor units. */
export interface OrderCancellation {
  id: number;
  order_id: number;
  reason: string | null;
  created_at: string;
  total_minor: number;
  card_refund_minor: number;
  credit_restored_minor: number;
  welfare_restored_minor: number;
  coins_restored: number;
  coins_clawed_back: number;
  coins_clawback_shortfall: number;
  refunds: { id: number; amount_minor: number; currency: string; status: "pending_finance" | "paid"; paid_at: string | null }[];
}

export interface OrderCancellationStatus {
  cancellable: boolean;
  code: string | null;
  message: string | null;
  cancellation: OrderCancellation | null;
}

export interface SavedAddressInput {
  title: string;
  recipient: string;
  phone: string;
  province: string;
  city: string;
  postal_code: string;
  line1: string;
  is_default?: boolean;
}

export interface SavedAddress extends SavedAddressInput {
  id: number;
  is_default: boolean;
  created_at: string;
  updated_at: string | null;
}

// ── Personal wallet «کیف پول ۶۰آنلاین» (backend migration 0095). IRR minor units. ──
export interface WalletTransaction {
  id: number;
  entry_type: string;
  title_fa: string;
  direction: "credit" | "debit";
  amount_minor: number;
  signed_amount_minor: number;
  currency: string;
  order_number: string | null;
  note: string | null;
  created_at: string;
}
export interface WalletTransactionPage { items: WalletTransaction[]; page: number; page_size: number; total: number }
export interface WalletTopup {
  id: number; reference: string; amount_minor: number; currency: string;
  status: "pending" | "redirected" | "paid" | "failed" | "expired";
  provider: string | null; failure_reason: string | null; created_at: string; paid_at: string | null;
}
export interface WalletSummary {
  balance_minor: number;
  currency: string;
  pending_withdrawal_minor: number;
  topup_min_minor: number;
  topup_max_minor: number;
  card_payment_mode: "live" | "test" | "unavailable";
  transactions: WalletTransactionPage;
  topups: WalletTopup[];
}
export interface BankAccount {
  id: number;
  bank_name: string;
  holder_name: string;
  card_last4: string | null;
  card_masked: string | null;
  sheba_masked: string | null;
  sheba_last4: string | null;
  has_sheba: boolean;
  is_default_refund: boolean;
  status: string;
  bank_verified: boolean;
  created_at: string;
}
export interface BankAccountInput {
  bank_name: string;
  holder_name: string;
  card_last4?: string;
  sheba?: string;
  is_default_refund?: boolean;
}
export interface WalletWithdrawal {
  id: number; reference: string; amount_minor: number; currency: string;
  status: "pending_finance" | "paid" | "rejected";
  bank_reference: string | null; staff_note: string | null; created_at: string; decided_at: string | null;
  bank_account_id: number; bank_account?: BankAccount | null;
}

export interface OrderItem {
  product_id: number;
  slug?: string;
  image_emoji?: string;
  title_fa: string;
  sku: string;
  unit_price_minor: number;
  quantity: number;
  line_total_minor: number;
}

export interface Address {
  recipient_name: string;
  recipient_phone: string;
  province: string;
  city: string;
  line1: string;
  postal_code: string;
}

export interface Supplier {
  id: number;
  display_name: string;
  legal_name: string;
  status: "active" | "inactive" | "suspended";
  rating_x10: number;
}

export interface FulfillmentOrder {
  id: number;
  order_id: number;
  status: "pending_assignment" | "assigned" | "accepted" | "preparing" | "ready" | "dispatched" | "delivered" | "cancelled" | "rejected" | "failed";
  supplier_name: string;
  created_at: string;
}

export type PaymentMethod = "card" | "credit" | "split";
