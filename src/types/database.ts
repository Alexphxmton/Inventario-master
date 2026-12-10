export type RoleCode = 'admin' | 'inventory_manager' | 'employee'

export type UnitType = 'unidad' | 'kg' | 'g' | 'l' | 'ml' | 'paquete'
export type BaseUnit = 'unidad' | 'g' | 'ml' | 'paquete'

export type MovementType =
  | 'purchase_in'
  | 'sale_out'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'waste_out'
  | 'return_in'
  | 'purchase_cancel_out'
  | 'sale_cancel_in'

export type AdjustmentType = 'adjustment_in' | 'adjustment_out' | 'waste' | 'return'

export interface Role {
  id: string
  code: RoleCode
  name: string
  description: string | null
  permissions: Record<string, boolean>
}

export interface Profile {
  id: string
  branch_id: string
  role_id: string
  full_name: string
  email: string
  phone: string | null
  is_active: boolean
  created_at: string
  updated_at: string
  role?: Role
}

export interface BusinessSettings {
  id: string
  branch_id: string
  business_name: string
  legal_name: string | null
  nit: string | null
  phone: string | null
  email: string | null
  address: string | null
  currency: string
  timezone: string
  date_format: string
  low_stock_alert_enabled: boolean
  allow_negative_stock: boolean
  default_units: UnitType[]
}

export interface Category {
  id: string
  branch_id: string
  name: string
  description: string | null
  color: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Product {
  id: string
  branch_id: string
  sku: string
  name: string
  description: string | null
  category_id: string
  unit: UnitType
  base_unit: BaseUnit
  unit_conversion_factor: number
  unit_cost: number
  sale_price: number | null
  min_stock: number
  min_stock_base: number
  current_stock_base: number
  is_direct_sale: boolean
  is_active: boolean
  created_at: string
  updated_at: string
  category?: Category
}

export interface Supplier {
  id: string
  branch_id: string
  name: string
  nit: string | null
  phone: string
  address: string | null
  email: string | null
  notes: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface PurchaseItem {
  id: string
  purchase_id: string
  product_id: string
  quantity: number
  unit: UnitType
  quantity_base: number
  unit_cost: number
  subtotal: number
  product?: Pick<Product, 'id' | 'sku' | 'name' | 'unit'>
}

export interface Purchase {
  id: string
  branch_id: string
  purchase_number: string
  supplier_id: string
  purchase_date: string
  invoice_number: string | null
  subtotal: number
  total: number
  notes: string | null
  status: 'confirmed' | 'cancelled'
  created_by: string
  cancelled_by: string | null
  cancelled_at: string | null
  cancellation_reason: string | null
  created_at: string
  supplier?: Pick<Supplier, 'id' | 'name' | 'nit' | 'phone'>
  creator?: Pick<Profile, 'id' | 'full_name'>
  items?: PurchaseItem[]
}

export interface MenuItem {
  id: string
  branch_id: string
  sku: string
  name: string
  description: string | null
  category_name: string
  sale_price: number
  item_type: 'prepared' | 'direct_sale'
  direct_product_id: string | null
  direct_quantity: number | null
  direct_unit: UnitType | null
  is_active: boolean
  created_at: string
  updated_at: string
  direct_product?: Product | null
  recipes?: Recipe[]
}

export interface RecipeItem {
  id: string
  recipe_id: string
  product_id: string
  quantity: number
  unit: UnitType
  quantity_base: number
  product?: Product
}

export interface Recipe {
  id: string
  branch_id: string
  menu_item_id: string
  version: number
  name: string
  notes: string | null
  is_active: boolean
  created_by: string | null
  created_at: string
  updated_at: string
  items?: RecipeItem[]
}

export interface SaleItem {
  id: string
  sale_id: string
  menu_item_id: string
  recipe_id: string | null
  quantity: number
  unit_price: number
  subtotal: number
  estimated_unit_cost: number
  menu_item?: Pick<MenuItem, 'id' | 'name' | 'sku' | 'item_type'>
}

export interface Sale {
  id: string
  branch_id: string
  sale_number: string
  sale_date: string
  total: number
  estimated_cost: number
  notes: string | null
  status: 'confirmed' | 'cancelled'
  created_by: string
  cancelled_by: string | null
  cancelled_at: string | null
  cancellation_reason: string | null
  created_at: string
  creator?: Pick<Profile, 'id' | 'full_name'>
  items?: SaleItem[]
}

export interface StockMovement {
  id: string
  branch_id: string
  product_id: string
  movement_type: MovementType
  direction: 'in' | 'out'
  quantity_base: number
  display_quantity: number
  display_unit: UnitType
  previous_stock_base: number
  new_stock_base: number
  unit_cost_base: number
  total_cost: number
  reference_type: string
  reference_id: string | null
  reference_code: string | null
  notes: string | null
  created_by: string
  created_at: string
  product?: Pick<Product, 'id' | 'sku' | 'name' | 'unit' | 'unit_conversion_factor' | 'category_id'> & {
    category?: Pick<Category, 'id' | 'name'>
  }
  creator?: Pick<Profile, 'id' | 'full_name'>
}

export interface InventoryAdjustment {
  id: string
  branch_id: string
  adjustment_number: string
  product_id: string
  adjustment_type: AdjustmentType
  quantity: number
  unit: UnitType
  quantity_base: number
  reason: string
  notes: string | null
  adjustment_date: string
  created_by: string
  created_at: string
  product?: Pick<Product, 'id' | 'sku' | 'name' | 'unit'>
  creator?: Pick<Profile, 'id' | 'full_name'>
}

export interface AuditLog {
  id: string
  branch_id: string
  user_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  details: string | null
  created_at: string
  user?: Pick<Profile, 'id' | 'full_name' | 'email'>
}

export interface DashboardMetrics {
  kpis: {
    total_ingredients: number
    available_stock_count: number
    low_stock_count: number
    out_of_stock_count: number
    inventory_value: number
    month_purchases_total: number
    month_purchases_count: number
    month_sales_total: number
    month_sales_count: number
    month_consumption_cost: number
  }
  monthly_series: {
    label: string
    purchases: number
    sales: number
  }[]
  top_products: {
    name: string
    quantity: number
    revenue: number
  }[]
  top_ingredients: {
    name: string
    unit: UnitType
    consumed: number
    cost: number
  }[]
  movement_evolution: {
    label: string
    entries: number
    exits: number
  }[]
}
