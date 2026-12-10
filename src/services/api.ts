import { supabase } from '@/lib/supabase'
import { getTimestampRangeForDates } from '@/lib/formatters'
import type {
  AdjustmentType,
  AuditLog,
  BusinessSettings,
  Category,
  DashboardMetrics,
  InventoryAdjustment,
  MenuItem,
  Product,
  Profile,
  Purchase,
  Role,
  RoleCode,
  Sale,
  StockMovement,
  Supplier,
  UnitType,
} from '@/types/database'

function handleError(error: { message: string } | null, fallback = 'Error de comunicación con la base de datos') {
  if (error) {
    throw new Error(error.message || fallback)
  }
}

export const api = {
  // ---------------------------------------------------------------------------
  // DASHBOARD
  // ---------------------------------------------------------------------------
  async getDashboardMetrics(): Promise<DashboardMetrics> {
    const { data, error } = await supabase.rpc('rpc_dashboard_metrics')
    handleError(error)
    return data as DashboardMetrics
  },

  async getRecentMovements(limit = 10): Promise<StockMovement[]> {
    const { data, error } = await supabase
      .from('stock_movements')
      .select('*, product:products(id, sku, name, unit, unit_conversion_factor), creator:profiles!stock_movements_created_by_fkey(id, full_name)')
      .order('created_at', { ascending: false })
      .limit(limit)
    handleError(error)
    return (data ?? []) as StockMovement[]
  },

  // ---------------------------------------------------------------------------
  // CATEGORÍAS
  // ---------------------------------------------------------------------------
  async getCategories(): Promise<Category[]> {
    const { data, error } = await supabase.from('categories').select('*').order('name')
    handleError(error)
    return (data ?? []) as Category[]
  },

  async createCategory(payload: { name: string; description?: string; color: string; is_active?: boolean }): Promise<Category> {
    const { data, error } = await supabase.from('categories').insert(payload).select().single()
    handleError(error)
    return data as Category
  },

  async updateCategory(id: string, payload: Partial<Pick<Category, 'name' | 'description' | 'color' | 'is_active'>>): Promise<Category> {
    const { data, error } = await supabase.from('categories').update(payload).eq('id', id).select().single()
    handleError(error)
    return data as Category
  },

  // ---------------------------------------------------------------------------
  // PRODUCTOS E INGREDIENTES
  // ---------------------------------------------------------------------------
  async getProducts(): Promise<Product[]> {
    const { data, error } = await supabase
      .from('products')
      .select('*, category:categories(*)')
      .order('name')
    handleError(error)
    return (data ?? []) as Product[]
  },

  async createProduct(payload: {
    sku: string
    name: string
    description?: string
    category_id: string
    unit: UnitType
    unit_cost: number
    sale_price?: number | null
    min_stock: number
    is_direct_sale: boolean
    is_active?: boolean
  }): Promise<Product> {
    const { data, error } = await supabase.from('products').insert(payload).select('*, category:categories(*)').single()
    handleError(error)
    return data as Product
  },

  async updateProduct(
    id: string,
    payload: Partial<{
      sku: string
      name: string
      description: string | null
      category_id: string
      unit: UnitType
      unit_cost: number
      sale_price: number | null
      min_stock: number
      is_direct_sale: boolean
      is_active: boolean
    }>,
  ): Promise<Product> {
    const { data, error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', id)
      .select('*, category:categories(*)')
      .single()
    handleError(error)
    return data as Product
  },

  async deleteProduct(id: string): Promise<void> {
    const { error } = await supabase.from('products').delete().eq('id', id)
    handleError(error)
  },

  // ---------------------------------------------------------------------------
  // PROVEEDORES
  // ---------------------------------------------------------------------------
  async getSuppliers(): Promise<Supplier[]> {
    const { data, error } = await supabase.from('suppliers').select('*').order('name')
    handleError(error)
    return (data ?? []) as Supplier[]
  },

  async createSupplier(payload: {
    name: string
    nit?: string
    phone: string
    address?: string
    email?: string
    notes?: string
    is_active?: boolean
  }): Promise<Supplier> {
    const { data, error } = await supabase.from('suppliers').insert(payload).select().single()
    handleError(error)
    return data as Supplier
  },

  async updateSupplier(id: string, payload: Partial<Supplier>): Promise<Supplier> {
    const { data, error } = await supabase.from('suppliers').update(payload).eq('id', id).select().single()
    handleError(error)
    return data as Supplier
  },

  // ---------------------------------------------------------------------------
  // COMPRAS
  // ---------------------------------------------------------------------------
  async getPurchases(filters?: { supplierId?: string; startDate?: string; endDate?: string }): Promise<Purchase[]> {
    let query = supabase
      .from('purchases')
      .select(
        '*, supplier:suppliers(id, name, nit, phone), creator:profiles!purchases_created_by_fkey(id, full_name), items:purchase_items(*, product:products(id, sku, name, unit))',
      )
      .order('purchase_date', { ascending: false })

    if (filters?.supplierId && filters.supplierId !== 'all') {
      query = query.eq('supplier_id', filters.supplierId)
    }
    const range = getTimestampRangeForDates(filters?.startDate, filters?.endDate)
    if (range.start) query = query.gte('purchase_date', range.start)
    if (range.endExclusive) query = query.lt('purchase_date', range.endExclusive)

    const { data, error } = await query
    handleError(error)
    return (data ?? []) as Purchase[]
  },

  async registerPurchase(payload: {
    supplier_id: string
    purchase_date: string
    invoice_number?: string
    notes?: string
    idempotency_key: string
    items: { product_id: string; quantity: number; unit: UnitType; unit_cost: number }[]
  }) {
    const { data, error } = await supabase.rpc('rpc_register_purchase', {
      p_supplier_id: payload.supplier_id,
      p_purchase_date: payload.purchase_date,
      p_invoice_number: payload.invoice_number ?? null,
      p_notes: payload.notes ?? null,
      p_items: payload.items,
      p_idempotency_key: payload.idempotency_key,
    })
    handleError(error)
    return data as { purchase_id: string; purchase_number: string; total: number; already_processed: boolean }
  },

  async cancelPurchase(purchaseId: string, reason: string) {
    const { data, error } = await supabase.rpc('rpc_cancel_purchase', {
      p_purchase_id: purchaseId,
      p_reason: reason,
    })
    handleError(error)
    return data
  },

  // ---------------------------------------------------------------------------
  // MENÚ Y RECETAS
  // ---------------------------------------------------------------------------
  async getMenuItems(): Promise<MenuItem[]> {
    const { data, error } = await supabase
      .from('menu_items')
      .select(
        '*, direct_product:products(*), recipes(*, items:recipe_items(*, product:products(*)))',
      )
      .order('name')
    handleError(error)
    return (data ?? []) as MenuItem[]
  },

  async createMenuItem(payload: {
    sku: string
    name: string
    description?: string
    category_name: string
    sale_price: number
    item_type: 'prepared' | 'direct_sale'
    direct_product_id?: string | null
    direct_quantity?: number | null
    direct_unit?: UnitType | null
    is_active?: boolean
  }): Promise<MenuItem> {
    const { data, error } = await supabase.from('menu_items').insert(payload).select().single()
    handleError(error)
    return data as MenuItem
  },

  async updateMenuItem(id: string, payload: Partial<MenuItem>): Promise<MenuItem> {
    const { data, error } = await supabase.from('menu_items').update(payload).eq('id', id).select().single()
    handleError(error)
    return data as MenuItem
  },

  async saveRecipe(payload: {
    menu_item_id: string
    name: string
    notes?: string
    activate: boolean
    items: { product_id: string; quantity: number; unit: UnitType }[]
  }) {
    const { data, error } = await supabase.rpc('rpc_save_recipe', {
      p_menu_item_id: payload.menu_item_id,
      p_name: payload.name,
      p_notes: payload.notes ?? null,
      p_items: payload.items,
      p_activate: payload.activate,
    })
    handleError(error)
    return data as { recipe_id: string; version: number; is_active: boolean }
  },

  async toggleRecipeActive(recipeId: string, menuItemId: string, active: boolean): Promise<void> {
    if (active) {
      const { error: deactError } = await supabase
        .from('recipes')
        .update({ is_active: false })
        .eq('menu_item_id', menuItemId)
        .eq('is_active', true)
      handleError(deactError)
    }
    const { error } = await supabase.from('recipes').update({ is_active: active }).eq('id', recipeId)
    handleError(error)
  },

  // ---------------------------------------------------------------------------
  // VENTAS
  // ---------------------------------------------------------------------------
  async getSales(filters?: { startDate?: string; endDate?: string }): Promise<Sale[]> {
    let query = supabase
      .from('sales')
      .select(
        '*, creator:profiles!sales_created_by_fkey(id, full_name), items:sale_items(*, menu_item:menu_items(id, name, sku, item_type))',
      )
      .order('sale_date', { ascending: false })

    const range = getTimestampRangeForDates(filters?.startDate, filters?.endDate)
    if (range.start) query = query.gte('sale_date', range.start)
    if (range.endExclusive) query = query.lt('sale_date', range.endExclusive)

    const { data, error } = await query
    handleError(error)
    return (data ?? []) as Sale[]
  },

  async registerSale(payload: {
    sale_date: string
    notes?: string
    idempotency_key: string
    items: { menu_item_id: string; quantity: number; unit_price?: number }[]
  }) {
    const { data, error } = await supabase.rpc('rpc_register_sale', {
      p_sale_date: payload.sale_date,
      p_notes: payload.notes ?? null,
      p_items: payload.items,
      p_idempotency_key: payload.idempotency_key,
    })
    handleError(error)
    return data as {
      sale_id: string
      sale_number: string
      total: number
      estimated_cost: number
      already_processed: boolean
    }
  },

  async cancelSale(saleId: string, reason: string) {
    const { data, error } = await supabase.rpc('rpc_cancel_sale', {
      p_sale_id: saleId,
      p_reason: reason,
    })
    handleError(error)
    return data
  },

  // ---------------------------------------------------------------------------
  // MOVIMIENTOS Y AJUSTES / MERMAS
  // ---------------------------------------------------------------------------
  async getMovements(filters?: {
    productId?: string
    categoryId?: string
    movementType?: string
    userId?: string
    startDate?: string
    endDate?: string
  }): Promise<StockMovement[]> {
    let query = supabase
      .from('stock_movements')
      .select(
        '*, product:products(id, sku, name, unit, unit_conversion_factor, category_id, category:categories(id, name)), creator:profiles!stock_movements_created_by_fkey(id, full_name)',
      )
      .order('created_at', { ascending: false })
      .limit(500)

    if (filters?.productId && filters.productId !== 'all') {
      query = query.eq('product_id', filters.productId)
    }
    if (filters?.movementType && filters.movementType !== 'all') {
      query = query.eq('movement_type', filters.movementType)
    }
    if (filters?.userId && filters.userId !== 'all') {
      query = query.eq('created_by', filters.userId)
    }
    const range = getTimestampRangeForDates(filters?.startDate, filters?.endDate)
    if (range.start) query = query.gte('created_at', range.start)
    if (range.endExclusive) query = query.lt('created_at', range.endExclusive)

    const { data, error } = await query
    handleError(error)
    const rows = (data ?? []) as StockMovement[]
    if (filters?.categoryId && filters.categoryId !== 'all') {
      return rows.filter((r) => r.product?.category_id === filters.categoryId)
    }
    return rows
  },

  async getAdjustments(): Promise<InventoryAdjustment[]> {
    const { data, error } = await supabase
      .from('inventory_adjustments')
      .select('*, product:products(id, sku, name, unit), creator:profiles!inventory_adjustments_created_by_fkey(id, full_name)')
      .order('adjustment_date', { ascending: false })
      .limit(200)
    handleError(error)
    return (data ?? []) as InventoryAdjustment[]
  },

  async registerAdjustment(payload: {
    product_id: string
    adjustment_type: AdjustmentType
    quantity: number
    unit: UnitType
    reason: string
    notes?: string
    adjustment_date: string
    idempotency_key: string
  }) {
    const { data, error } = await supabase.rpc('rpc_register_adjustment', {
      p_product_id: payload.product_id,
      p_adjustment_type: payload.adjustment_type,
      p_quantity: payload.quantity,
      p_unit: payload.unit,
      p_reason: payload.reason,
      p_notes: payload.notes ?? null,
      p_adjustment_date: payload.adjustment_date,
      p_idempotency_key: payload.idempotency_key,
    })
    handleError(error)
    return data
  },

  // ---------------------------------------------------------------------------
  // USUARIOS, ROLES, CONFIGURACIÓN Y AUDITORÍA
  // ---------------------------------------------------------------------------
  async getRoles(): Promise<Role[]> {
    const { data, error } = await supabase.from('roles').select('*').order('name')
    handleError(error)
    return (data ?? []) as Role[]
  },

  async getProfiles(): Promise<Profile[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*, role:roles(*)')
      .order('full_name')
    handleError(error)
    return (data ?? []) as Profile[]
  },

  async adminUpdateUser(payload: {
    target_user_id: string
    role_code: RoleCode
    is_active: boolean
    full_name: string
    phone?: string
  }) {
    const { data, error } = await supabase.rpc('rpc_admin_update_user', {
      p_target_user_id: payload.target_user_id,
      p_role_code: payload.role_code,
      p_is_active: payload.is_active,
      p_full_name: payload.full_name,
      p_phone: payload.phone ?? null,
    })
    handleError(error)
    return data
  },

  async getBusinessSettings(): Promise<BusinessSettings> {
    const { data, error } = await supabase.from('business_settings').select('*').limit(1).single()
    handleError(error)
    return data as BusinessSettings
  },

  async updateBusinessSettings(id: string, payload: Partial<BusinessSettings>): Promise<BusinessSettings> {
    const { data, error } = await supabase.from('business_settings').update(payload).eq('id', id).select().single()
    handleError(error)
    return data as BusinessSettings
  },

  async getAuditLogs(limit = 100): Promise<AuditLog[]> {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*, user:profiles!audit_logs_user_id_fkey(id, full_name, email)')
      .order('created_at', { ascending: false })
      .limit(limit)
    handleError(error)
    return (data ?? []) as AuditLog[]
  },
}
