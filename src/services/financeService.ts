import { supabase } from '../config/supabase';
import type {
  IncomeCategory,
  ManualTransaction,
  CreateTransactionData,
  FinancialPeriod,
  FinancialSummary,
  FinancialTransaction,
  FinancialHealth,
  FinanceReportPDFOptions,
  GSTReportSummary,
  GSTReportItem,
  GSTReportPDFOptions,
  VATReportSummary,
  VATSaleItem,
  VATPurchaseItem,
  VATReportPDFOptions
} from '../types/finance';
import type { CompanySettings } from '../types/invoice';

export type {
  IncomeCategory,
  ManualTransaction,
  CreateTransactionData,
  FinancialPeriod,
  FinancialSummary,
  FinancialTransaction,
  FinancialHealth,
  FinanceReportPDFOptions,
  GSTReportSummary,
  GSTReportItem,
  GSTReportPDFOptions,
  VATReportSummary,
  VATSaleItem,
  VATPurchaseItem,
  VATReportPDFOptions
};

// Strip DB-generated / read-only columns before inserting or updating manual_transactions
const sanitizeManualTransactionPayload = (
  payload: Partial<CreateTransactionData> & { company_settings_id?: string | null }
): Record<string, unknown> => {
  const sanitized: Record<string, unknown> = { ...payload };
  delete sanitized.net_amount;
  delete sanitized.created_at;
  delete sanitized.updated_at;
  delete sanitized.id;
  delete sanitized.transaction_number;
  return sanitized;
};

// ==================== SERVICE ====================

export const financeService = {
  // ==================== INCOME CATEGORIES ====================

  async getIncomeCategories(): Promise<IncomeCategory[]> {
    const { data, error } = await supabase
      .from('income_categories')
      .select('*')
      .eq('is_active', true)
      .order('name');
    if (error) throw error;
    return data || [];
  },

  async createIncomeCategory(name: string, description?: string): Promise<IncomeCategory> {
    const { data, error } = await supabase
      .from('income_categories')
      .insert({ name, description })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async updateIncomeCategory(id: string, updates: Partial<IncomeCategory>): Promise<IncomeCategory> {
    const { data, error } = await supabase
      .from('income_categories')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async deleteIncomeCategory(id: string): Promise<void> {
    const { error } = await supabase
      .from('income_categories')
      .update({ is_active: false })
      .eq('id', id);
    if (error) throw error;
  },

  async getIndianCompanyId(): Promise<string | null> {
    try {
      const { data } = await supabase
        .from('company_settings')
        .select('id, is_default, country:countries(code)')
        .eq('is_active', true);
      if (!data || data.length === 0) return null;
      const indian = data.find((c: any) => {
        const countryObj = Array.isArray(c?.country) ? c.country[0] : c?.country;
        const code = (countryObj?.code || '').toUpperCase();
        return c?.is_default || code === 'IN' || code === 'IND';
      }) || data[0];
      return indian?.id || null;
    } catch {
      return null;
    }
  },

  // ==================== MANUAL TRANSACTIONS ====================

  async getTransactions(filters?: {
    type?: 'income' | 'expense';
    startDate?: string;
    endDate?: string;
    reconciled?: boolean;
    company_settings_id?: string;
  }): Promise<ManualTransaction[]> {
    let query = supabase
      .from('manual_transactions')
      .select('*')
      .order('transaction_date', { ascending: false });

    if (filters?.type) query = query.eq('transaction_type', filters.type);
    if (filters?.startDate) query = query.gte('transaction_date', filters.startDate);
    if (filters?.endDate) query = query.lte('transaction_date', filters.endDate);
    if (filters?.reconciled !== undefined) query = query.eq('is_reconciled', filters.reconciled);
    if (filters?.company_settings_id) {
      const indianCompanyId = await this.getIndianCompanyId();
      const isIndian = indianCompanyId && filters.company_settings_id === indianCompanyId;
      if (isIndian) {
        query = query.or(`company_settings_id.eq.${filters.company_settings_id},company_settings_id.is.null`);
      } else {
        query = query.eq('company_settings_id', filters.company_settings_id);
      }
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async getTransactionById(id: string): Promise<ManualTransaction | null> {
    const { data, error } = await supabase
      .from('manual_transactions')
      .select('*')
      .eq('id', id)
      .single();

    if (error && error.code !== 'PGRST116') throw error;
    return data;
  },

  async createTransaction(transactionData: CreateTransactionData): Promise<ManualTransaction> {
    let companySettingsId = transactionData.company_settings_id;
    if (!companySettingsId) {
      companySettingsId = (await this.getIndianCompanyId()) || undefined;
    }

    const insertData = sanitizeManualTransactionPayload({
      ...transactionData,
      company_settings_id: companySettingsId
    });

    const { data, error } = await supabase
      .from('manual_transactions')
      .insert(insertData)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async updateTransaction(id: string, updates: Partial<CreateTransactionData>): Promise<ManualTransaction> {
    const updateData = sanitizeManualTransactionPayload(updates);

    const { data, error } = await supabase
      .from('manual_transactions')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async deleteTransaction(id: string): Promise<void> {
    const { error } = await supabase
      .from('manual_transactions')
      .delete()
      .eq('id', id);

    if (error) throw error;
  },

  async reconcileTransaction(id: string): Promise<void> {
    const { error } = await supabase
      .from('manual_transactions')
      .update({
        is_reconciled: true,
        reconciled_at: new Date().toISOString()
      })
      .eq('id', id);

    if (error) throw error;
  },

  // ==================== FINANCIAL PERIODS ====================

  async getFinancialPeriods(type?: 'monthly' | 'quarterly' | 'annual'): Promise<FinancialPeriod[]> {
    let query = supabase
      .from('financial_periods')
      .select('*')
      .order('start_date', { ascending: false });

    if (type) query = query.eq('period_type', type);

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  // ==================== FINANCIAL REPORTS ====================

  async getIncomeData(startDate: string, endDate: string, companySettingsId?: string): Promise<FinancialTransaction[]> {
    console.log('💰 getIncomeData called with date range:', { startDate, endDate, companySettingsId });
    const indianCompanyId = await this.getIndianCompanyId();
    const isIndian = !companySettingsId || (indianCompanyId && companySettingsId === indianCompanyId);

    // Get payments from invoices (actual cash received)
    const { data: payments, error: paymentError } = await supabase
      .from('payments')
      .select(`
        id, 
        created_at,
        payment_date, 
        amount, 
        inr_amount,
        original_amount,
        original_currency_code,
        payment_method, 
        reference_number,
        notes,
        invoices!inner(
          *,
          customers(company_name)
        )
      `)
      .gte('payment_date', startDate)
      .lte('payment_date', endDate);

    console.log('💰 Payments query result:', { count: payments?.length || 0, error: paymentError?.message });

    if (paymentError) {
      console.error('Payment query error:', paymentError);
      // Fallback to old logic if payments table doesn't exist or query fails
      return this.getIncomeDataFallback(startDate, endDate, companySettingsId);
    }

    // Get manual income
    let manualQuery = supabase
      .from('manual_transactions')
      .select('*')
      .eq('transaction_type', 'income')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (companySettingsId) {
      if (isIndian) {
        manualQuery = manualQuery.or(`company_settings_id.eq.${companySettingsId},company_settings_id.is.null`);
      } else {
        manualQuery = manualQuery.eq('company_settings_id', companySettingsId);
      }
    }

    const { data: manualIncome, error: manualError } = await manualQuery;

    if (manualError) throw manualError;

    const income: FinancialTransaction[] = [];

    // Group payments by invoice_id to handle duplicate payment records from re-marking paid
    const paymentsByInvoice: Record<string, any[]> = {};
    (payments || []).forEach((payment: any) => {
      const invId = payment.invoices?.id || payment.invoice_id;
      if (!invId) return;
      if (!paymentsByInvoice[invId]) {
        paymentsByInvoice[invId] = [];
      }
      paymentsByInvoice[invId].push(payment);
    });

    const validPaymentsList: any[] = [];
    
    // For each invoice, if there are multiple payment records, prioritize real/manual payments over auto-sync trigger rows
    Object.entries(paymentsByInvoice).forEach(([, payList]) => {
      if (payList.length > 1) {
        payList.sort((a, b) => {
          const aIsAuto = Boolean((a.reference_number || '').startsWith('AUTO-') || (a.notes || '').includes('Auto-'));
          const bIsAuto = Boolean((b.reference_number || '').startsWith('AUTO-') || (b.notes || '').includes('Auto-'));
          if (aIsAuto !== bIsAuto) {
            return aIsAuto ? 1 : -1; // Non-auto comes first
          }
          const timeB = new Date(b.created_at || b.payment_date || 0).getTime();
          const timeA = new Date(a.created_at || a.payment_date || 0).getTime();
          return timeB - timeA;
        });
        // Keep the best payment
        validPaymentsList.push(payList[0]);
        // Delete older duplicate / auto payments from DB in background
        const staleIds = payList.slice(1).map(p => p.id).filter(Boolean);
        if (staleIds.length > 0) {
          supabase.from('payments').delete().in('id', staleIds).then(({ error }) => {
            if (error) console.warn('Cleaned stale payment records:', error.message);
          });
        }
      } else {
        validPaymentsList.push(payList[0]);
      }
    });

    // Transform payments from invoices
    validPaymentsList.forEach((payment: any) => {
      const inv = payment.invoices;
      if (!inv) return;
      if (companySettingsId) {
        if (isIndian) {
          if (inv.company_settings_id && inv.company_settings_id !== companySettingsId) return;
        } else {
          if (inv.company_settings_id !== companySettingsId) return;
        }
      }

      const isIndEntity = !inv.company_settings_id || (indianCompanyId && inv.company_settings_id === indianCompanyId) || isIndian;
      const isInvoiceNonINR = inv.currency_code && inv.currency_code !== 'INR';

      let actualAmount = payment.amount;
      let actualCurrency = inv.currency_code || 'INR';

      if (isIndEntity || payment.inr_amount || payment.original_currency_code === 'INR') {
        actualCurrency = 'INR';
        // Priority 1: Check if invoice has paid_amount directly saved
        if (inv.paid_amount && Number(inv.paid_amount) > 0) {
          actualAmount = Number(inv.paid_amount);
        }
        // Priority 2: Payment has inr_amount
        else if (payment.inr_amount && Number(payment.inr_amount) > 0) {
          actualAmount = Number(payment.inr_amount);
        }
        // Priority 3: Payment recorded in original INR
        else if (payment.original_currency_code === 'INR' && payment.original_amount) {
          actualAmount = Number(payment.original_amount);
        }
        // Priority 4: Foreign currency invoice with INR payment
        else if (isInvoiceNonINR) {
          if (payment.amount > (inv.total_amount || 0) * 2) {
            actualAmount = Number(payment.amount);
          } else {
            const rate = inv.exchange_rate || (inv.inr_total_amount && inv.total_amount ? inv.inr_total_amount / inv.total_amount : 1);
            actualAmount = Number(payment.amount) * rate;
          }
        } else {
          actualAmount = Number(payment.amount);
        }
      }

      const totalInv = Number(isIndEntity ? (inv.inr_total_amount || inv.total_amount || 0) : (inv.total_amount || 0));
      let taxInv = Number(isIndEntity ? (inv.inr_tax_amount || inv.tax_amount || 0) : (inv.tax_amount || 0));
      const subtotalInv = Number(isIndEntity ? (inv.inr_subtotal || inv.subtotal || 0) : (inv.subtotal || 0));

      // Derive tax if taxInv was 0 but totalInv > subtotalInv
      if (taxInv === 0 && totalInv > subtotalInv && subtotalInv > 0) {
        taxInv = Math.round((totalInv - subtotalInv) * 100) / 100;
      }

      let actualTax = 0;
      let actualNet = actualAmount;

      if (totalInv > 0 && taxInv > 0) {
        if (Math.abs(actualAmount - totalInv) < 0.05) {
          actualTax = taxInv;
          actualNet = subtotalInv > 0 ? subtotalInv : Math.round((actualAmount - taxInv) * 100) / 100;
        } else {
          const taxRatio = taxInv / totalInv;
          actualTax = Math.round((actualAmount * taxRatio) * 100) / 100;
          actualNet = Math.round((actualAmount - actualTax) * 100) / 100;
        }
      }

      income.push({
        source_type: 'invoice',
        source_id: payment.id || inv.id,
        reference_number: inv.invoice_number,
        transaction_date: payment.payment_date,
        party_name: inv.customers?.company_name || 'Unknown',
        party_type: 'customer',
        gross_amount: actualAmount,
        tax_amount: actualTax,
        net_amount: actualNet,
        currency: actualCurrency,
        description: `Invoice Payment - ${inv.invoice_number}`
      });
    });

    // Transform manual income
    (manualIncome || []).forEach((mi: ManualTransaction) => {
      income.push({
        source_type: 'manual',
        source_id: mi.id,
        reference_number: mi.transaction_number,
        transaction_date: mi.transaction_date,
        party_name: mi.party_name || 'Unknown',
        party_type: mi.party_type || 'other',
        gross_amount: mi.amount,
        tax_amount: mi.tax_amount,
        net_amount: mi.net_amount,
        currency: mi.currency,
        description: mi.title,
        category: mi.category || undefined
      });
    });

    return income.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
  },

  // Fallback method for income data if payments table query fails
  async getIncomeDataFallback(startDate: string, endDate: string, companySettingsId?: string): Promise<FinancialTransaction[]> {
    const indianCompanyId = await this.getIndianCompanyId();
    const isIndian = !companySettingsId || (indianCompanyId && companySettingsId === indianCompanyId);

    // Get paid invoices (by invoice_date as fallback)
    let invoiceQuery = supabase
      .from('invoices')
      .select('*, customers(company_name)')
      .eq('status', 'paid')
      .gte('invoice_date', startDate)
      .lte('invoice_date', endDate);

    if (companySettingsId) {
      if (isIndian) {
        invoiceQuery = invoiceQuery.or(`company_settings_id.eq.${companySettingsId},company_settings_id.is.null`);
      } else {
        invoiceQuery = invoiceQuery.eq('company_settings_id', companySettingsId);
      }
    }

    const { data: invoices, error: invoiceError } = await invoiceQuery;

    if (invoiceError) throw invoiceError;

    // Get manual income
    let manualQuery = supabase
      .from('manual_transactions')
      .select('*')
      .eq('transaction_type', 'income')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (companySettingsId) {
      if (isIndian) {
        manualQuery = manualQuery.or(`company_settings_id.eq.${companySettingsId},company_settings_id.is.null`);
      } else {
        manualQuery = manualQuery.eq('company_settings_id', companySettingsId);
      }
    }

    const { data: manualIncome, error: manualError } = await manualQuery;

    if (manualError) throw manualError;

    const income: FinancialTransaction[] = [];

    // Transform invoices
    (invoices || []).forEach((inv: any) => {
      const isIndEntity = !inv.company_settings_id || (indianCompanyId && inv.company_settings_id === indianCompanyId);
      const isInvoiceNonINR = inv.currency_code && inv.currency_code !== 'INR';

      let actualAmount = inv.total_amount;
      let actualCurrency = inv.currency_code || 'INR';

      if (isIndEntity) {
        actualCurrency = 'INR';
        if (inv.paid_amount && Number(inv.paid_amount) > 0) {
          actualAmount = Number(inv.paid_amount);
        } else if (isInvoiceNonINR && inv.inr_total_amount) {
          actualAmount = Number(inv.inr_total_amount);
        }
      }

      const totalInv = Number(isIndEntity ? (inv.inr_total_amount || inv.total_amount || 0) : (inv.total_amount || 0));
      let taxInv = Number(isIndEntity ? (inv.inr_tax_amount || inv.tax_amount || 0) : (inv.tax_amount || 0));
      const subtotalInv = Number(isIndEntity ? (inv.inr_subtotal || inv.subtotal || 0) : (inv.subtotal || 0));

      if (taxInv === 0 && totalInv > subtotalInv && subtotalInv > 0) {
        taxInv = Math.round((totalInv - subtotalInv) * 100) / 100;
      }

      let actualTax = 0;
      let actualNet = actualAmount;

      if (totalInv > 0 && taxInv > 0) {
        if (Math.abs(actualAmount - totalInv) < 0.05) {
          actualTax = taxInv;
          actualNet = subtotalInv > 0 ? subtotalInv : Math.round((actualAmount - taxInv) * 100) / 100;
        } else {
          const taxRatio = taxInv / totalInv;
          actualTax = Math.round((actualAmount * taxRatio) * 100) / 100;
          actualNet = Math.round((actualAmount - actualTax) * 100) / 100;
        }
      }

      income.push({
        source_type: 'invoice',
        source_id: inv.id,
        reference_number: inv.invoice_number,
        transaction_date: inv.invoice_date,
        party_name: inv.customers?.company_name || 'Unknown',
        party_type: 'customer',
        gross_amount: actualAmount,
        tax_amount: actualTax,
        net_amount: actualNet,
        currency: actualCurrency,
        description: 'Invoice Payment'
      });
    });

    // Transform manual income
    (manualIncome || []).forEach((mi: ManualTransaction) => {
      income.push({
        source_type: 'manual',
        source_id: mi.id,
        reference_number: mi.transaction_number,
        transaction_date: mi.transaction_date,
        party_name: mi.party_name || 'Unknown',
        party_type: mi.party_type || 'other',
        gross_amount: mi.amount,
        tax_amount: mi.tax_amount,
        net_amount: mi.net_amount,
        currency: mi.currency,
        description: mi.title,
        category: mi.category || undefined
      });
    });

    return income.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
  },

  async getExpenseData(startDate: string, endDate: string, companySettingsId?: string): Promise<FinancialTransaction[]> {
    const indianCompanyId = await this.getIndianCompanyId();
    const isIndian = !companySettingsId || (indianCompanyId && companySettingsId === indianCompanyId);

    // Get paid expenses
    let expenseQuery = supabase
      .from('expenses')
      .select('*, expense_categories(name), vendors(name)')
      .eq('status', 'approved')
      .eq('payment_status', 'paid')
      .gte('payment_date', startDate)
      .lte('payment_date', endDate);

    if (companySettingsId) {
      if (isIndian) {
        expenseQuery = expenseQuery.or(`company_settings_id.eq.${companySettingsId},company_settings_id.is.null`);
      } else {
        expenseQuery = expenseQuery.eq('company_settings_id', companySettingsId);
      }
    }

    const { data: expenses, error: expenseError } = await expenseQuery;

    if (expenseError) throw expenseError;

    // Get paid salary slips
    const { data: salaries, error: salaryError } = await supabase
      .from('salary_slips')
      .select('*, employees(full_name, company_settings_id)')
      .eq('status', 'paid')
      .gte('payment_date', startDate)
      .lte('payment_date', endDate);

    if (salaryError) throw salaryError;

    // Get paid bonuses
    const { data: bonuses, error: bonusError } = await supabase
      .from('employee_bonuses')
      .select('*, employees:employee_id(full_name, company_settings_id)')
      .eq('payment_status', 'paid')
      .gte('payment_date', startDate)
      .lte('payment_date', endDate);

    if (bonusError) throw bonusError;

    // Get manual expenses
    let manualQuery = supabase
      .from('manual_transactions')
      .select('*')
      .eq('transaction_type', 'expense')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (companySettingsId) {
      if (isIndian) {
        manualQuery = manualQuery.or(`company_settings_id.eq.${companySettingsId},company_settings_id.is.null`);
      } else {
        manualQuery = manualQuery.eq('company_settings_id', companySettingsId);
      }
    }

    const { data: manualExpenses, error: manualError } = await manualQuery;

    if (manualError) throw manualError;

    const filteredSalaries = (salaries || []).filter((sal: any) => {
      if (!companySettingsId) return true;
      const salCompanyId = sal.company_settings_id || sal.employees?.company_settings_id;
      if (isIndian) {
        return !salCompanyId || salCompanyId === companySettingsId;
      }
      return salCompanyId === companySettingsId;
    });

    const filteredBonuses = (bonuses || []).filter((bon: any) => {
      if (!companySettingsId) return true;
      const bonCompanyId = bon.company_settings_id || bon.employees?.company_settings_id;
      if (isIndian) {
        return !bonCompanyId || bonCompanyId === companySettingsId;
      }
      return bonCompanyId === companySettingsId;
    });

    const expenseList: FinancialTransaction[] = [];

    // Transform expenses
    (expenses || []).forEach((exp: any) => {
      expenseList.push({
        source_type: 'expense',
        source_id: exp.id,
        reference_number: exp.expense_number,
        transaction_date: exp.payment_date || exp.expense_date,
        party_name: exp.vendors?.name || exp.vendor_name || 'Unknown',
        party_type: 'vendor',
        gross_amount: exp.amount,
        tax_amount: exp.tax_amount || 0,
        net_amount: exp.total_amount,
        currency: exp.currency || 'INR',
        description: exp.title,
        category: exp.expense_categories?.name
      });
    });

    // Transform salaries
    filteredSalaries.forEach((sal: any) => {
      const salaryDate = new Date(sal.salary_year, sal.salary_month - 1, 1);
      expenseList.push({
        source_type: 'salary',
        source_id: sal.id,
        reference_number: `SAL-${sal.salary_year}-${String(sal.salary_month).padStart(2, '0')}-${sal.id.substring(0, 8)}`,
        transaction_date: sal.payment_date || salaryDate.toISOString().split('T')[0],
        party_name: sal.employees?.full_name || 'Unknown',
        party_type: 'employee',
        gross_amount: sal.gross_salary,
        tax_amount: sal.total_deductions || 0,
        net_amount: sal.net_salary,
        currency: 'INR',
        description: `Salary - ${salaryDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`,
        category: 'Salaries'
      });
    });

    // Transform bonuses
    filteredBonuses.forEach((bon: any) => {
      expenseList.push({
        source_type: 'bonus',
        source_id: bon.id,
        reference_number: `BONUS-${bon.id.substring(0, 8)}`,
        transaction_date: bon.payment_date,
        party_name: bon.employees?.full_name || 'Unknown',
        party_type: 'employee',
        gross_amount: bon.amount,
        tax_amount: bon.tax_amount || 0,
        net_amount: bon.net_amount,
        currency: 'INR',
        description: bon.bonus_name,
        category: 'Bonuses'
      });
    });

    // Transform manual expenses
    (manualExpenses || []).forEach((me: ManualTransaction) => {
      expenseList.push({
        source_type: 'manual',
        source_id: me.id,
        reference_number: me.transaction_number,
        transaction_date: me.transaction_date,
        party_name: me.party_name || 'Unknown',
        party_type: me.party_type || 'other',
        gross_amount: me.amount,
        tax_amount: me.tax_amount,
        net_amount: me.net_amount,
        currency: me.currency,
        description: me.title,
        category: me.category || undefined
      });
    });

    return expenseList.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
  },

  async getFinancialSummary(startDate: string, endDate: string, periodName?: string, companySettingsId?: string): Promise<FinancialSummary> {
    const income = await this.getIncomeData(startDate, endDate, companySettingsId);
    const expenses = await this.getExpenseData(startDate, endDate, companySettingsId);

    // Separate capital from income (capital is a balance-sheet item, not P&L income)
    const isCapital = (t: FinancialTransaction) => t.source_type !== 'invoice' && t.category === 'Capital';
    const capitalTransactions = income.filter(isCapital);
    const nonCapitalIncome = income.filter(t => !isCapital(t));

    // Calculate income totals (excluding capital)
    const invoiceIncome = nonCapitalIncome.filter(i => i.source_type === 'invoice').reduce((sum, i) => sum + i.net_amount, 0);
    const manualIncome = nonCapitalIncome.filter(i => i.source_type === 'manual').reduce((sum, i) => sum + i.net_amount, 0);
    const totalIncome = invoiceIncome + manualIncome;

    // Calculate tax totals on income
    const invoiceTax = nonCapitalIncome.filter(i => i.source_type === 'invoice').reduce((sum, i) => sum + (i.tax_amount || 0), 0);
    const manualTax = nonCapitalIncome.filter(i => i.source_type === 'manual').reduce((sum, i) => sum + (i.tax_amount || 0), 0);
    const totalTax = invoiceTax + manualTax;
    const grossIncome = totalIncome + totalTax;

    // Capital total
    const totalCapital = capitalTransactions.reduce((sum, i) => sum + i.net_amount, 0);

    // Calculate expense totals
    const operationalExpenses = expenses.filter(e => e.source_type === 'expense').reduce((sum, e) => sum + e.net_amount, 0);
    const salaries = expenses.filter(e => e.source_type === 'salary').reduce((sum, e) => sum + e.net_amount, 0);
    const bonuses = expenses.filter(e => e.source_type === 'bonus').reduce((sum, e) => sum + e.net_amount, 0);
    const manualExpenses = expenses.filter(e => e.source_type === 'manual').reduce((sum, e) => sum + e.net_amount, 0);
    const totalExpenses = operationalExpenses + salaries + bonuses + manualExpenses;
    const expenseTax = expenses.reduce((sum, e) => sum + (e.tax_amount || 0), 0);
    const netTaxPayable = Math.max(0, totalTax - expenseTax);

    const netProfit = totalIncome - totalExpenses;
    const profitMargin = totalIncome > 0 ? (netProfit / totalIncome) * 100 : 0;

    // Dynamic income breakdown grouped by category/source (excluding capital)
    const incomeGroups: Record<string, number> = {};
    nonCapitalIncome.forEach(t => {
      const label = t.source_type === 'invoice' ? 'Invoice Revenue' : (t.category || 'Other Income');
      incomeGroups[label] = (incomeGroups[label] || 0) + t.net_amount;
    });
    const incomeBreakdown = Object.entries(incomeGroups)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([label, amount]) => ({ label, amount }));

    // Capital breakdown
    const capitalBreakdown = totalCapital > 0 ? [{ label: 'Capital', amount: totalCapital }] : [];

    // Dynamic expense breakdown grouped by category/source
    const expenseSourceLabels: Record<string, string> = {
      salary: 'Salaries',
      bonus: 'Bonuses',
      expense: 'Operational Expenses',
      manual: 'Other Expenses',
    };
    const expenseGroups: Record<string, number> = {};
    expenses.forEach(t => {
      const label = t.category || expenseSourceLabels[t.source_type] || t.source_type;
      expenseGroups[label] = (expenseGroups[label] || 0) + t.net_amount;
    });
    const expenseBreakdown = Object.entries(expenseGroups)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([label, amount]) => ({ label, amount }));

    return {
      period: periodName || `${startDate} to ${endDate}`,
      startDate,
      endDate,
      income: {
        invoices: invoiceIncome,
        manualIncome,
        total: totalIncome,
        tax: totalTax,
        gross: grossIncome,
        breakdown: incomeBreakdown
      },
      capital: {
        total: totalCapital,
        breakdown: capitalBreakdown
      },
      expenses: {
        operationalExpenses,
        salaries,
        bonuses,
        manualExpenses,
        total: totalExpenses,
        tax: expenseTax,
        breakdown: expenseBreakdown
      },
      taxLiability: {
        outputTax: totalTax,
        inputTax: expenseTax,
        netTaxPayable
      },
      netProfit,
      profitMargin: Math.round(profitMargin * 100) / 100,
      cashFlow: {
        inflow: grossIncome,
        outflow: totalExpenses,
        net: grossIncome - totalExpenses
      }
    };
  },

  async getFinancialHealth(companySettingsId?: string): Promise<FinancialHealth> {
    const today = new Date();
    const currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const yearStart = today.getMonth() >= 3 
      ? new Date(today.getFullYear(), 3, 1) 
      : new Date(today.getFullYear() - 1, 3, 1);

    const currentMonthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const lastMonthEnd = new Date(today.getFullYear(), today.getMonth(), 0);

    // Get current month summary
    const currentSummary = await this.getFinancialSummary(
      currentMonth.toISOString().split('T')[0],
      currentMonthEnd.toISOString().split('T')[0],
      undefined,
      companySettingsId
    );

    // Get last month summary
    const lastSummary = await this.getFinancialSummary(
      lastMonth.toISOString().split('T')[0],
      lastMonthEnd.toISOString().split('T')[0],
      undefined,
      companySettingsId
    );

    // Get YTD summary
    const ytdSummary = await this.getFinancialSummary(
      yearStart.toISOString().split('T')[0],
      today.toISOString().split('T')[0],
      undefined,
      companySettingsId
    );

    // Get pending receivables (unpaid invoices)
    let unpaidQuery = supabase
      .from('invoices')
      .select('total_amount')
      .in('status', ['sent', 'overdue']);

    if (companySettingsId) {
      unpaidQuery = unpaidQuery.or(`company_settings_id.eq.${companySettingsId},company_settings_id.is.null`);
    }

    const { data: unpaidInvoices } = await unpaidQuery;

    const pendingReceivables = (unpaidInvoices || []).reduce((sum: number, inv: any) => sum + (inv.total_amount || 0), 0);

    // Get pending payables (approved but unpaid expenses)
    let unpaidExpQuery = supabase
      .from('expenses')
      .select('total_amount')
      .eq('status', 'approved')
      .eq('payment_status', 'pending');

    if (companySettingsId) {
      unpaidExpQuery = unpaidExpQuery.or(`company_settings_id.eq.${companySettingsId},company_settings_id.is.null`);
    }

    const { data: unpaidExpenses } = await unpaidExpQuery;

    const pendingPayables = (unpaidExpenses || []).reduce((sum: number, exp: any) => sum + (exp.total_amount || 0), 0);

    // Calculate month over month growth
    const monthOverMonthGrowth = lastSummary.income.total > 0
      ? ((currentSummary.income.total - lastSummary.income.total) / lastSummary.income.total) * 100
      : 0;

    // Calculate average monthly figures (based on months elapsed in FY)
    const monthsElapsed = Math.max(1, Math.ceil((today.getTime() - yearStart.getTime()) / (30 * 24 * 60 * 60 * 1000)));
    const averageMonthlyRevenue = ytdSummary.income.total / monthsElapsed;
    const averageMonthlyExpense = ytdSummary.expenses.total / monthsElapsed;

    return {
      currentRatio: pendingPayables > 0 ? pendingReceivables / pendingPayables : pendingReceivables > 0 ? Infinity : 1,
      profitMargin: ytdSummary.profitMargin,
      monthOverMonthGrowth: Math.round(monthOverMonthGrowth * 100) / 100,
      yearToDateProfit: ytdSummary.netProfit,
      averageMonthlyRevenue: Math.round(averageMonthlyRevenue),
      averageMonthlyExpense: Math.round(averageMonthlyExpense),
      pendingReceivables,
      pendingPayables
    };
  },

  async getMonthlyTrend(months: number = 12, companySettingsId?: string): Promise<{ month: string; income: number; expenses: number; profit: number }[]> {
    const trend = [];
    const today = new Date();

    for (let i = months - 1; i >= 0; i--) {
      const monthStart = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const monthEnd = new Date(today.getFullYear(), today.getMonth() - i + 1, 0);

      const summary = await this.getFinancialSummary(
        monthStart.toISOString().split('T')[0],
        monthEnd.toISOString().split('T')[0],
        undefined,
        companySettingsId
      );

      trend.push({
        month: monthStart.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
        income: summary.income.total,
        expenses: summary.expenses.total,
        profit: summary.netProfit
      });
    }

    return trend;
  },

  // ==================== STATUTORY GST REPORTING (INDIAN LAW / GSTR-3B) ====================

  /**
   * Generates a comprehensive GSTR-3B Statutory Tax Report adhering to the
   * Central Goods and Services Tax Act, 2017 and State / Integrated GST laws.
   */
  async getGSTReport(startDate: string, endDate: string, companySettingsId?: string): Promise<GSTReportSummary> {
    const indianCompanyId = await this.getIndianCompanyId();
    const effectiveCompanyId = companySettingsId || indianCompanyId || undefined;

    // 1. Fetch Company Settings
    let companySettings: CompanySettings | null = null;
    if (effectiveCompanyId) {
      const { data } = await supabase
        .from('company_settings')
        .select('*, country:countries(*)')
        .eq('id', effectiveCompanyId)
        .maybeSingle();
      companySettings = data;
    }
    if (!companySettings) {
      const { data } = await supabase
        .from('company_settings')
        .select('*, country:countries(*)')
        .eq('is_default', true)
        .maybeSingle();
      companySettings = data;
    }

    const defaultComp: CompanySettings = companySettings || {
      id: effectiveCompanyId || '',
      company_name: 'KDADKS PRIVATE LIMITED',
      legal_name: 'KDADKS PRIVATE LIMITED',
      address_line1: 'Corporate Office',
      city: 'Gurugram',
      state: 'Haryana',
      postal_code: '122001',
      country_id: 'IN',
      gstin: '06AAACK9999K1Z5',
      pan: 'AAACK9999K',
      cin: 'U72200HR2023PTC109999',
      is_default: true,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    const companyState = (defaultComp.state || 'Haryana').trim().toLowerCase();

    // 2. Fetch Invoices (Outward Supplies)
    let invQuery = supabase
      .from('invoices')
      .select(`
        id, invoice_number, invoice_date, subtotal, tax_amount, total_amount, currency_code,
        company_settings_id, status, inr_subtotal, inr_tax_amount, inr_total_amount,
        customers (
          id, company_name, gstin, state, country_id,
          country:countries (code, name)
        ),
        invoice_items (
          id, item_name, description, quantity, unit_price, line_total, tax_rate, tax_amount, hsn_code
        )
      `)
      .gte('invoice_date', startDate)
      .lte('invoice_date', endDate)
      .neq('status', 'cancelled');

    if (effectiveCompanyId) {
      invQuery = invQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }

    const { data: rawInvoices, error: invError } = await invQuery;
    if (invError) console.warn('GST Report - Invoice query warning:', invError.message);

    // Also include invoices whose payments were received in this period (cash receipts)
    const invoicesMap = new Map<string, any>();
    (rawInvoices || []).forEach((inv: any) => invoicesMap.set(inv.id, inv));

    try {
      const { data: periodPayments } = await supabase
        .from('payments')
        .select(`
          id, payment_date, amount, inr_amount,
          invoices (
            id, invoice_number, invoice_date, subtotal, tax_amount, total_amount, currency_code,
            company_settings_id, status, inr_subtotal, inr_tax_amount, inr_total_amount,
            customers (
              id, company_name, gstin, state, country_id,
              country:countries (code, name)
            ),
            invoice_items (
              id, item_name, description, quantity, unit_price, line_total, tax_rate, tax_amount, hsn_code
            )
          )
        `)
        .gte('payment_date', startDate)
        .lte('payment_date', endDate);

      (periodPayments || []).forEach((p: any) => {
        const inv = Array.isArray(p.invoices) ? p.invoices[0] : p.invoices;
        if (inv && inv.status !== 'cancelled' && !invoicesMap.has(inv.id)) {
          if (effectiveCompanyId && inv.company_settings_id && inv.company_settings_id !== effectiveCompanyId) {
            return;
          }
          invoicesMap.set(inv.id, inv);
        }
      });
    } catch (payErr) {
      console.warn('GST Report - Payments query warning:', payErr);
    }

    const allInvoices = Array.from(invoicesMap.values());

    // 3. Fetch Manual Transactions (Income & Expenses)
    let manualIncomeQuery = supabase
      .from('manual_transactions')
      .select('*')
      .eq('transaction_type', 'income')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (effectiveCompanyId) {
      manualIncomeQuery = manualIncomeQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }
    const { data: rawManualIncome } = await manualIncomeQuery;

    let manualExpenseQuery = supabase
      .from('manual_transactions')
      .select('*')
      .eq('transaction_type', 'expense')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (effectiveCompanyId) {
      manualExpenseQuery = manualExpenseQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }
    const { data: rawManualExpenses } = await manualExpenseQuery;

    // 4. Fetch Expenses (Inward Supplies / Purchases for ITC)
    let expQuery = supabase
      .from('expenses')
      .select(`
        id, expense_number, expense_date, payment_date, amount, tax_amount, total_amount, currency,
        company_settings_id, status, title, description,
        vendors (
          id, name, gstin, address
        ),
        expense_categories (
          id, name
        )
      `)
      .or(`and(expense_date.gte.${startDate},expense_date.lte.${endDate}),and(payment_date.gte.${startDate},payment_date.lte.${endDate})`)
      .neq('status', 'rejected');

    if (effectiveCompanyId) {
      expQuery = expQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }
    const { data: rawExpenses, error: expError } = await expQuery;
    if (expError) console.warn('GST Report - Expense query warning:', expError.message);

    // ==================== PROCESS OUTWARD SUPPLIES (INTAKE / OUTPUT TAX) ====================
    const outwardItems: GSTReportItem[] = [];
    let taxable31aValue = 0, taxable31aIGST = 0, taxable31aCGST = 0, taxable31aSGST = 0;
    let zeroRated31bValue = 0, zeroRated31bIGST = 0;
    const nilRated31cValue = 0;

    allInvoices.forEach((inv: any) => {
      const cust = Array.isArray(inv.customers) ? inv.customers[0] : inv.customers;
      const custState = (cust?.state || '').trim().toLowerCase();
      const countryObj = Array.isArray(cust?.country) ? cust.country[0] : cust?.country;
      const custCountryCode = (countryObj?.code || cust?.country_id || 'IN').toUpperCase();
      const isExport = custCountryCode !== 'IN' && custCountryCode !== 'IND';

      const taxableVal = Number(inv.inr_subtotal || inv.subtotal || 0);
      let taxVal = Number(inv.inr_tax_amount || inv.tax_amount || 0);
      let totalVal = Number(inv.inr_total_amount || inv.total_amount || 0);

      // Fallback: If taxVal is 0 but totalVal > taxableVal, compute difference
      if (taxVal === 0 && totalVal > taxableVal && taxableVal > 0) {
        taxVal = Math.round((totalVal - taxableVal) * 100) / 100;
      }
      if (taxVal === 0 && inv.invoice_items && inv.invoice_items.length > 0) {
        taxVal = inv.invoice_items.reduce((s: number, item: any) => {
          const itTax = Number(item.inr_tax_amount || item.tax_amount || 0);
          if (itTax > 0) return s + itTax;
          const rate = Number(item.tax_rate || 0);
          const lineTot = Number(item.inr_line_total || item.line_total || 0);
          return s + (rate > 0 ? (lineTot * rate) / 100 : 0);
        }, 0);
      }
      if (totalVal === 0) {
        totalVal = taxableVal + taxVal;
      }

      let supplyType: 'intra-state' | 'inter-state' | 'export' = 'intra-state';
      let igst = 0, cgst = 0, sgst = 0;

      if (isExport) {
        supplyType = 'export';
        if (taxVal > 0) {
          igst = taxVal;
          zeroRated31bValue += taxableVal;
          zeroRated31bIGST += igst;
        } else {
          zeroRated31bValue += taxableVal;
        }
      } else {
        const isIntraState = !custState || custState === companyState;
        if (isIntraState) {
          supplyType = 'intra-state';
          cgst = Math.round((taxVal / 2) * 100) / 100;
          sgst = Math.round((taxVal - cgst) * 100) / 100;
          taxable31aValue += taxableVal;
          taxable31aCGST += cgst;
          taxable31aSGST += sgst;
        } else {
          supplyType = 'inter-state';
          igst = taxVal;
          taxable31aValue += taxableVal;
          taxable31aIGST += igst;
        }
      }

      outwardItems.push({
        id: inv.id,
        date: inv.invoice_date,
        reference_number: inv.invoice_number,
        party_name: cust?.company_name || 'Domestic Customer',
        party_gstin: cust?.gstin || undefined,
        party_state: cust?.state || (isExport ? 'Overseas / SEZ' : defaultComp.state),
        place_of_supply: cust?.state || (isExport ? 'Overseas' : defaultComp.state),
        supply_type: supplyType,
        taxable_amount: taxableVal,
        igst_amount: igst,
        cgst_amount: cgst,
        sgst_amount: sgst,
        total_tax: taxVal,
        total_amount: totalVal,
        hsn_code: inv.invoice_items?.[0]?.hsn_code || '998314'
      });
    });

    (rawManualIncome || []).forEach((mi: ManualTransaction) => {
      const taxableVal = mi.amount;
      const taxVal = mi.tax_amount || 0;
      const totalVal = mi.net_amount || (taxableVal + taxVal);
      const isIntraState = true;
      const cgst = Math.round((taxVal / 2) * 100) / 100;
      const sgst = Math.round((taxVal - cgst) * 100) / 100;

      taxable31aValue += taxableVal;
      taxable31aCGST += cgst;
      taxable31aSGST += sgst;

      outwardItems.push({
        id: mi.id,
        date: mi.transaction_date,
        reference_number: mi.transaction_number,
        party_name: mi.party_name || 'Direct Receipt',
        party_state: defaultComp.state,
        place_of_supply: defaultComp.state,
        supply_type: isIntraState ? 'intra-state' : 'inter-state',
        taxable_amount: taxableVal,
        igst_amount: 0,
        cgst_amount: cgst,
        sgst_amount: sgst,
        total_tax: taxVal,
        total_amount: totalVal,
        category: mi.category || 'Direct Income'
      });
    });

    // Sort outward items descending by date
    outwardItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const totalOutwardTaxable = taxable31aValue + zeroRated31bValue + nilRated31cValue;
    const totalOutwardIGST = taxable31aIGST + zeroRated31bIGST;
    const totalOutwardCGST = taxable31aCGST;
    const totalOutwardSGST = taxable31aSGST;
    const totalOutputTax = totalOutwardIGST + totalOutwardCGST + totalOutwardSGST;

    // ==================== PROCESS INWARD SUPPLIES (OUTGOING / ELIGIBLE ITC) ====================
    const inwardItems: GSTReportItem[] = [];
    let itcAllOtherValue = 0, itcAllOtherIGST = 0, itcAllOtherCGST = 0, itcAllOtherSGST = 0;
    const itcImportValue = 0, itcImportIGST = 0;

    (rawExpenses || []).forEach((exp: any) => {
      const taxableVal = Number(exp.amount || 0);
      let taxVal = Number(exp.tax_amount || 0);
      const totalVal = Number(exp.total_amount || (taxableVal + taxVal));
      if (taxVal === 0 && totalVal > taxableVal && taxableVal > 0) {
        taxVal = Math.round((totalVal - taxableVal) * 100) / 100;
      }
      const vendor = exp.vendors;
      const vGstin = vendor?.gstin || '';

      // Determine state from GSTIN first 2 digits if available, else default to intra-state
      let isInterState = false;
      const companyGstinPrefix = (defaultComp.gstin || '').substring(0, 2);
      if (vGstin && vGstin.length >= 2 && companyGstinPrefix) {
        isInterState = vGstin.substring(0, 2) !== companyGstinPrefix;
      }

      let igst = 0, cgst = 0, sgst = 0;
      if (isInterState) {
        igst = taxVal;
        itcAllOtherValue += taxableVal;
        itcAllOtherIGST += igst;
      } else {
        cgst = Math.round((taxVal / 2) * 100) / 100;
        sgst = Math.round((taxVal - cgst) * 100) / 100;
        itcAllOtherValue += taxableVal;
        itcAllOtherCGST += cgst;
        itcAllOtherSGST += sgst;
      }

      inwardItems.push({
        id: exp.id,
        date: exp.expense_date,
        reference_number: exp.expense_number,
        party_name: vendor?.name || exp.title || 'Business Vendor',
        party_gstin: vGstin || undefined,
        party_state: isInterState ? 'Inter-State' : defaultComp.state,
        place_of_supply: defaultComp.state,
        supply_type: isInterState ? 'inter-state' : 'intra-state',
        taxable_amount: taxableVal,
        igst_amount: igst,
        cgst_amount: cgst,
        sgst_amount: sgst,
        total_tax: taxVal,
        total_amount: totalVal,
        category: exp.expense_categories?.name || exp.title || 'Operational Expense'
      });
    });

    (rawManualExpenses || []).forEach((me: ManualTransaction) => {
      const taxableVal = me.amount;
      const taxVal = me.tax_amount || 0;
      const totalVal = me.net_amount || (taxableVal + taxVal);
      const cgst = Math.round((taxVal / 2) * 100) / 100;
      const sgst = Math.round((taxVal - cgst) * 100) / 100;

      itcAllOtherValue += taxableVal;
      itcAllOtherCGST += cgst;
      itcAllOtherSGST += sgst;

      inwardItems.push({
        id: me.id,
        date: me.transaction_date,
        reference_number: me.transaction_number,
        party_name: me.party_name || 'Operational Expense',
        party_state: defaultComp.state,
        place_of_supply: defaultComp.state,
        supply_type: 'intra-state',
        taxable_amount: taxableVal,
        igst_amount: 0,
        cgst_amount: cgst,
        sgst_amount: sgst,
        total_tax: taxVal,
        total_amount: totalVal,
        category: me.category || 'General Expense'
      });
    });

    // Sort inward items descending by date
    inwardItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const totalEligibleIGST = itcAllOtherIGST + itcImportIGST;
    const totalEligibleCGST = itcAllOtherCGST;
    const totalEligibleSGST = itcAllOtherSGST;
    const totalEligibleITC = totalEligibleIGST + totalEligibleCGST + totalEligibleSGST;
    const totalInwardTaxable = itcAllOtherValue + itcImportValue;

    // ==================== PROCESS OVERALL DUE (TABLE 6.1 PAYMENT OF TAX) ====================
    // Offset logic per tax head:
    const igstPaidITC = Math.min(totalOutwardIGST, totalEligibleIGST);
    const igstPayableCash = Math.max(0, totalOutwardIGST - totalEligibleIGST);
    const igstCarriedForward = Math.max(0, totalEligibleIGST - totalOutwardIGST);

    const cgstPaidITC = Math.min(totalOutwardCGST, totalEligibleCGST);
    const cgstPayableCash = Math.max(0, totalOutwardCGST - totalEligibleCGST);
    const cgstCarriedForward = Math.max(0, totalEligibleCGST - totalOutwardCGST);

    const sgstPaidITC = Math.min(totalOutwardSGST, totalEligibleSGST);
    const sgstPayableCash = Math.max(0, totalOutwardSGST - totalEligibleSGST);
    const sgstCarriedForward = Math.max(0, totalEligibleSGST - totalOutwardSGST);

    const totalPayableCash = igstPayableCash + cgstPayableCash + sgstPayableCash;
    const totalCarriedForward = igstCarriedForward + cgstCarriedForward + sgstCarriedForward;

    let overallStatus: 'payable' | 'credit_carried_forward' | 'nil' = 'nil';
    if (totalPayableCash > 0) overallStatus = 'payable';
    else if (totalCarriedForward > 0) overallStatus = 'credit_carried_forward';

    // Calculate Indian Financial Year & Statutory Due Date
    const endD = new Date(endDate);
    const endMonth = endD.getMonth(); // 0-11
    const endYear = endD.getFullYear();
    const fyStart = endMonth >= 3 ? endYear : endYear - 1;
    const financialYear = `FY ${fyStart}-${String(fyStart + 1).slice(-2)}`;

    // Statutory Due Date: 20th of the month following the end of the period
    const nextMonthDate = new Date(endYear, endMonth + 1, 20);
    const statutoryDueDate = nextMonthDate.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });

    const periodLabel = `${new Date(startDate).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })} – ${new Date(endDate).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}`;

    return {
      periodLabel,
      startDate,
      endDate,
      financialYear,
      companySettings: defaultComp,
      statutoryDueDate,
      intake: {
        totalTaxableValue: totalOutwardTaxable,
        totalOutputTax,
        igst: totalOutwardIGST,
        cgst: totalOutwardCGST,
        sgst: totalOutwardSGST,
        cess: 0,
        table31: {
          outwardTaxable: {
            nature_of_supplies: '(a) Outward taxable supplies (other than zero rated, nil rated & exempted)',
            table_reference: '3.1(a)',
            taxable_value: taxable31aValue,
            igst: taxable31aIGST,
            cgst: taxable31aCGST,
            sgst: taxable31aSGST,
            cess: 0,
            total_tax: taxable31aIGST + taxable31aCGST + taxable31aSGST
          },
          zeroRated: {
            nature_of_supplies: '(b) Outward taxable supplies (zero rated - exports / SEZ)',
            table_reference: '3.1(b)',
            taxable_value: zeroRated31bValue,
            igst: zeroRated31bIGST,
            cgst: 0,
            sgst: 0,
            cess: 0,
            total_tax: zeroRated31bIGST
          },
          nilRatedExempt: {
            nature_of_supplies: '(c) Other outward supplies (nil rated, exempted)',
            table_reference: '3.1(c)',
            taxable_value: nilRated31cValue,
            igst: 0,
            cgst: 0,
            sgst: 0,
            cess: 0,
            total_tax: 0
          },
          inwardReverseCharge: {
            nature_of_supplies: '(d) Inward supplies liable to reverse charge',
            table_reference: '3.1(d)',
            taxable_value: 0,
            igst: 0,
            cgst: 0,
            sgst: 0,
            cess: 0,
            total_tax: 0
          },
          total: {
            nature_of_supplies: 'Total Outward Supplies & Liabilities',
            table_reference: '3.1 Total',
            taxable_value: totalOutwardTaxable,
            igst: totalOutwardIGST,
            cgst: totalOutwardCGST,
            sgst: totalOutwardSGST,
            cess: 0,
            total_tax: totalOutputTax
          }
        },
        items: outwardItems
      },
      outgoing: {
        totalTaxableValue: totalInwardTaxable,
        totalEligibleITC,
        igst: totalEligibleIGST,
        cgst: totalEligibleCGST,
        sgst: totalEligibleSGST,
        cess: 0,
        table4: {
          allOtherITC: {
            details: '(5) All other ITC (Inward supplies from registered persons)',
            table_reference: '4(A)(5)',
            taxable_value: itcAllOtherValue,
            igst: itcAllOtherIGST,
            cgst: itcAllOtherCGST,
            sgst: itcAllOtherSGST,
            cess: 0,
            total_itc: itcAllOtherIGST + itcAllOtherCGST + itcAllOtherSGST
          },
          importServices: {
            details: '(2) Import of services',
            table_reference: '4(A)(2)',
            taxable_value: itcImportValue,
            igst: itcImportIGST,
            cgst: 0,
            sgst: 0,
            cess: 0,
            total_itc: itcImportIGST
          },
          reverseCharge: {
            details: '(3) Inward supplies liable to reverse charge',
            table_reference: '4(A)(3)',
            taxable_value: 0,
            igst: 0,
            cgst: 0,
            sgst: 0,
            cess: 0,
            total_itc: 0
          },
          itcReversed: {
            details: '(B) ITC Reversed (As per rules 42 & 43)',
            table_reference: '4(B)',
            taxable_value: 0,
            igst: 0,
            cgst: 0,
            sgst: 0,
            cess: 0,
            total_itc: 0
          },
          netEligibleITC: {
            details: '(C) Net ITC Available (A) - (B)',
            table_reference: '4(C)',
            taxable_value: totalInwardTaxable,
            igst: totalEligibleIGST,
            cgst: totalEligibleCGST,
            sgst: totalEligibleSGST,
            cess: 0,
            total_itc: totalEligibleITC
          }
        },
        items: inwardItems
      },
      overallDue: {
        status: overallStatus,
        totalNetPayable: totalPayableCash,
        totalCreditCarriedForward: totalCarriedForward,
        igst: {
          description: 'Integrated Tax (IGST)',
          tax_payable: totalOutwardIGST,
          paid_via_itc: igstPaidITC,
          tax_paid_in_cash: igstPayableCash,
          balance_credit_carried_forward: igstCarriedForward
        },
        cgst: {
          description: 'Central Tax (CGST)',
          tax_payable: totalOutwardCGST,
          paid_via_itc: cgstPaidITC,
          tax_paid_in_cash: cgstPayableCash,
          balance_credit_carried_forward: cgstCarriedForward
        },
        sgst: {
          description: 'State / UT Tax (SGST)',
          tax_payable: totalOutwardSGST,
          paid_via_itc: sgstPaidITC,
          tax_paid_in_cash: sgstPayableCash,
          balance_credit_carried_forward: sgstCarriedForward
        },
        cess: {
          description: 'Cess',
          tax_payable: 0,
          paid_via_itc: 0,
          tax_paid_in_cash: 0,
          balance_credit_carried_forward: 0
        },
        total: {
          description: 'Total Tax Due / Payable in Cash',
          tax_payable: totalOutputTax,
          paid_via_itc: igstPaidITC + cgstPaidITC + sgstPaidITC,
          tax_paid_in_cash: totalPayableCash,
          balance_credit_carried_forward: totalCarriedForward
        }
      }
    };
  },

  // ==================== STATUTORY VAT REPORTING (IRISH LAW / REVENUE VAT 3) ====================

  /**
   * Generates a comprehensive VAT 3 Statutory Return Report adhering to the
   * Value-Added Tax Consolidation Act 2010 and Revenue Commissioners Ireland rules.
   */
  async getVATReport(startDate: string, endDate: string, companySettingsId?: string): Promise<VATReportSummary> {
    const EU_CODES = new Set([
      'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU',
      'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
      'AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC',
      'HUN', 'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE'
    ]);

    // 1. Fetch Irish Company Settings
    let companySettings: CompanySettings | null = null;
    if (companySettingsId) {
      const { data } = await supabase
        .from('company_settings')
        .select('*, country:countries(*)')
        .eq('id', companySettingsId)
        .maybeSingle();
      companySettings = data;
    }
    if (!companySettings) {
      const { data } = await supabase
        .from('company_settings')
        .select('*, country:countries(*)')
        .eq('is_active', true);
      if (data && data.length > 0) {
        companySettings = data.find((c: any) => {
          const countryObj = Array.isArray(c?.country) ? c.country[0] : c?.country;
          const code = (countryObj?.code || c?.country_id || '').toUpperCase();
          return code === 'IE' || code === 'IRL' || !!c?.cro_number || !!c?.vat_number;
        }) || null;
      }
    }

    const defaultComp: CompanySettings = companySettings || {
      id: companySettingsId || '',
      company_name: 'Kdadks Incorporation Limited',
      legal_name: 'Kdadks Incorporation Limited',
      address_line1: 'The Digital Hub, Rainsford Street',
      city: 'Dublin 8',
      state: 'Dublin',
      postal_code: 'D08 YX37',
      country_id: 'IE',
      cro_number: '748192',
      vat_number: 'IE3948210AH',
      is_default: false,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // 2. Fetch Invoices (Outward Sales / Box T1)
    const effectiveCompanyId = companySettingsId || companySettings?.id;
    let invQuery = supabase
      .from('invoices')
      .select(`
        id, invoice_number, invoice_date, subtotal, tax_amount, total_amount, currency_code,
        company_settings_id, status, notes,
        customers (
          id, company_name, gstin, country_id,
          country:countries (code, name)
        ),
        invoice_items (
          id, item_name, description, quantity, unit_price, line_total, tax_rate, tax_amount
        )
      `)
      .gte('invoice_date', startDate)
      .lte('invoice_date', endDate)
      .neq('status', 'cancelled');

    if (effectiveCompanyId) {
      invQuery = invQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }
    const { data: rawInvoices, error: invError } = await invQuery;
    if (invError) console.warn('VAT Report - Invoice query warning:', invError.message);

    // Also include invoices whose payments were received in this period
    const invoicesMap = new Map<string, any>();
    (rawInvoices || []).forEach((inv: any) => invoicesMap.set(inv.id, inv));

    try {
      const { data: periodPayments } = await supabase
        .from('payments')
        .select(`
          id, payment_date, amount,
          invoices (
            id, invoice_number, invoice_date, subtotal, tax_amount, total_amount, currency_code,
            company_settings_id, status, notes,
            customers (
              id, company_name, gstin, country_id,
              country:countries (code, name)
            ),
            invoice_items (
              id, item_name, description, quantity, unit_price, line_total, tax_rate, tax_amount
            )
          )
        `)
        .gte('payment_date', startDate)
        .lte('payment_date', endDate);

      (periodPayments || []).forEach((p: any) => {
        const inv = Array.isArray(p.invoices) ? p.invoices[0] : p.invoices;
        if (inv && inv.status !== 'cancelled' && !invoicesMap.has(inv.id)) {
          if (effectiveCompanyId && inv.company_settings_id && inv.company_settings_id !== effectiveCompanyId) {
            return;
          }
          invoicesMap.set(inv.id, inv);
        }
      });
    } catch (payErr) {
      console.warn('VAT Report - Payments query warning:', payErr);
    }

    const allInvoices = Array.from(invoicesMap.values());

    // 3. Fetch Manual Transactions
    let manualIncomeQuery = supabase
      .from('manual_transactions')
      .select('*')
      .eq('transaction_type', 'income')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (effectiveCompanyId) {
      manualIncomeQuery = manualIncomeQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }
    const { data: rawManualIncome } = await manualIncomeQuery;

    let manualExpenseQuery = supabase
      .from('manual_transactions')
      .select('*')
      .eq('transaction_type', 'expense')
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate);

    if (effectiveCompanyId) {
      manualExpenseQuery = manualExpenseQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }
    const { data: rawManualExpenses } = await manualExpenseQuery;

    // 4. Fetch Expenses (Inward Purchases / Box T2)
    let expQuery = supabase
      .from('expenses')
      .select(`
        id, expense_number, expense_date, payment_date, amount, tax_amount, total_amount, currency,
        company_settings_id, status, title, description,
        vendors (
          id, name, address
        ),
        expense_categories (
          id, name
        )
      `)
      .or(`and(expense_date.gte.${startDate},expense_date.lte.${endDate}),and(payment_date.gte.${startDate},payment_date.lte.${endDate})`)
      .neq('status', 'rejected');

    if (effectiveCompanyId) {
      expQuery = expQuery.or(`company_settings_id.eq.${effectiveCompanyId},company_settings_id.is.null`);
    }
    const { data: rawExpenses, error: expError } = await expQuery;
    if (expError) console.warn('VAT Report - Expense query warning:', expError.message);

    // ==================== PROCESS OUTWARD SALES (BOX T1 INTAKE) ====================
    const salesItems: VATSaleItem[] = [];
    let grossTurnover = 0;
    let netTurnover = 0;
    let boxT1 = 0;

    // Rate breakdown buckets:
    let stdTurnover = 0, stdVAT = 0;
    let redTurnover = 0, redVAT = 0;
    let secTurnover = 0, secVAT = 0;
    let zeroTurnover = 0;
    let exemptTurnover = 0;

    // Statistical Box accumulators
    const boxE1 = 0;  // Intra-EU Goods Sent
    let boxES1 = 0; // Intra-EU Services Supplied (VIES)

    allInvoices.forEach((inv: any) => {
      const cust = Array.isArray(inv.customers) ? inv.customers[0] : inv.customers;
      const countryObj = Array.isArray(cust?.country) ? cust.country[0] : cust?.country;
      const cCode = (countryObj?.code || cust?.country_id || 'IE').toUpperCase();
      const isIreland = cCode === 'IE' || cCode === 'IRL';
      const isEU = !isIreland && EU_CODES.has(cCode);
      const isNonEU = !isIreland && !isEU;

      const destinationType: 'domestic' | 'intra-eu' | 'export-non-eu' = isIreland
        ? 'domestic'
        : isEU
        ? 'intra-eu'
        : 'export-non-eu';

      const netAmt = Number(inv.subtotal || 0);
      let vatAmt = Number(inv.tax_amount || 0);
      let grossAmt = Number(inv.total_amount || 0);

      if (vatAmt === 0 && grossAmt > netAmt && netAmt > 0) {
        vatAmt = Math.round((grossAmt - netAmt) * 100) / 100;
      }
      if (vatAmt === 0 && inv.invoice_items && inv.invoice_items.length > 0) {
        vatAmt = inv.invoice_items.reduce((s: number, it: any) => {
          const itemTax = Number(it.tax_amount || 0);
          if (itemTax > 0) return s + itemTax;
          const rate = Number(it.tax_rate || 0);
          const lineTot = Number(it.line_total || 0);
          return s + (rate > 0 ? (lineTot * rate) / 100 : 0);
        }, 0);
      }
      if (grossAmt === 0) {
        grossAmt = netAmt + vatAmt;
      }

      grossTurnover += grossAmt;
      netTurnover += netAmt;
      boxT1 += vatAmt;

      let effectiveRate = 0;
      if (netAmt > 0 && vatAmt > 0) {
        effectiveRate = Math.round((vatAmt / netAmt) * 100);
      }

      if (isEU) {
        boxES1 += netAmt; // Tech consulting / professional services supplied intra-EU
        zeroTurnover += netAmt;
      } else if (isNonEU) {
        zeroTurnover += netAmt; // Export outside EU
      } else {
        // Domestic Irish Supplies
        if (vatAmt === 0) {
          exemptTurnover += netAmt;
        } else if (effectiveRate >= 20) {
          stdTurnover += netAmt;
          stdVAT += vatAmt;
        } else if (effectiveRate >= 11 && effectiveRate < 20) {
          redTurnover += netAmt;
          redVAT += vatAmt;
        } else if (effectiveRate > 0 && effectiveRate < 11) {
          secTurnover += netAmt;
          secVAT += vatAmt;
        } else {
          stdTurnover += netAmt;
          stdVAT += vatAmt;
        }
      }

      salesItems.push({
        id: inv.id,
        date: inv.invoice_date,
        reference_number: inv.invoice_number,
        customer_name: cust?.company_name || 'Client',
        vat_number: cust?.vat_number || cust?.gstin || undefined,
        country_code: cCode,
        destination_type: destinationType,
        rate_percentage: isEU || isNonEU ? 0 : effectiveRate || 23,
        net_amount: netAmt,
        vat_amount: vatAmt,
        gross_amount: grossAmt,
        description: inv.notes || 'Professional IT Services'
      });
    });

    (rawManualIncome || []).forEach((mi: ManualTransaction) => {
      const netAmt = mi.amount;
      const vatAmt = mi.tax_amount || 0;
      const grossAmt = mi.net_amount || (netAmt + vatAmt);

      grossTurnover += grossAmt;
      netTurnover += netAmt;
      boxT1 += vatAmt;

      if (vatAmt > 0) {
        stdTurnover += netAmt;
        stdVAT += vatAmt;
      } else {
        zeroTurnover += netAmt;
      }

      salesItems.push({
        id: mi.id,
        date: mi.transaction_date,
        reference_number: mi.transaction_number,
        customer_name: mi.party_name || 'Direct Client Receipt',
        country_code: 'IE',
        destination_type: 'domestic',
        rate_percentage: vatAmt > 0 ? 23 : 0,
        net_amount: netAmt,
        vat_amount: vatAmt,
        gross_amount: grossAmt,
        description: mi.title
      });
    });

    salesItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    // ==================== PROCESS INWARD PURCHASES (BOX T2 OUTGOING) ====================
    const purchaseItems: VATPurchaseItem[] = [];
    let grossPurchases = 0;
    let netPurchases = 0;
    let boxT2 = 0;
    const catMap: Record<string, { netAmount: number; vatAmount: number }> = {};

    const boxE2 = 0;  // Intra-EU Goods Received
    const boxES2 = 0; // Intra-EU Services Received (Reverse Charge)

    (rawExpenses || []).forEach((exp: any) => {
      const netAmt = Number(exp.amount || 0);
      let vatAmt = Number(exp.tax_amount || 0);
      const grossAmt = Number(exp.total_amount || (netAmt + vatAmt));
      if (vatAmt === 0 && grossAmt > netAmt && netAmt > 0) {
        vatAmt = Math.round((grossAmt - netAmt) * 100) / 100;
      }
      const catName = exp.expense_categories?.name || 'Operational Purchases';

      grossPurchases += grossAmt;
      netPurchases += netAmt;
      boxT2 += vatAmt;

      if (!catMap[catName]) catMap[catName] = { netAmount: 0, vatAmount: 0 };
      catMap[catName].netAmount += netAmt;
      catMap[catName].vatAmount += vatAmt;

      purchaseItems.push({
        id: exp.id,
        date: exp.expense_date,
        reference_number: exp.expense_number,
        vendor_name: exp.vendors?.name || exp.title || 'Supplier',
        category: catName,
        origin_type: 'domestic',
        net_amount: netAmt,
        vat_amount: vatAmt,
        gross_amount: grossAmt,
        description: exp.description || exp.title
      });
    });

    (rawManualExpenses || []).forEach((me: ManualTransaction) => {
      const netAmt = me.amount;
      const vatAmt = me.tax_amount || 0;
      const grossAmt = me.net_amount || (netAmt + vatAmt);
      const catName = me.category || 'General Inward Spend';

      grossPurchases += grossAmt;
      netPurchases += netAmt;
      boxT2 += vatAmt;

      if (!catMap[catName]) catMap[catName] = { netAmount: 0, vatAmount: 0 };
      catMap[catName].netAmount += netAmt;
      catMap[catName].vatAmount += vatAmt;

      purchaseItems.push({
        id: me.id,
        date: me.transaction_date,
        reference_number: me.transaction_number,
        vendor_name: me.party_name || 'Vendor',
        category: catName,
        origin_type: 'domestic',
        net_amount: netAmt,
        vat_amount: vatAmt,
        gross_amount: grossAmt,
        description: me.title
      });
    });

    purchaseItems.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const breakdownByCategory = Object.entries(catMap).map(([category, val]) => ({
      category,
      netAmount: val.netAmount,
      vatAmount: val.vatAmount
    }));

    // ==================== PROCESS OVERALL DUE (BOX T3 / T4) ====================
    let overallStatus: 'payable' | 'repayable' | 'nil' = 'nil';
    let boxT3 = 0;
    let boxT4 = 0;

    if (boxT1 > boxT2) {
      boxT3 = Math.round((boxT1 - boxT2) * 100) / 100;
      overallStatus = 'payable';
    } else if (boxT2 > boxT1) {
      boxT4 = Math.round((boxT2 - boxT1) * 100) / 100;
      overallStatus = 'repayable';
    }

    const endD = new Date(endDate);
    const endMonth = endD.getMonth();
    const endYear = endD.getFullYear();

    // Paper filing due date: 19th of the following month
    const paperDueDateObj = new Date(endYear, endMonth + 1, 19);
    const statutoryDueDate = paperDueDateObj.toLocaleDateString('en-IE', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });

    // ROS filing due date: 23rd of the following month
    const rosDueDateObj = new Date(endYear, endMonth + 1, 23);
    const rosDueDate = rosDueDateObj.toLocaleDateString('en-IE', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });

    const periodLabel = `${new Date(startDate).toLocaleDateString('en-IE', { month: 'short', day: 'numeric', year: 'numeric' })} – ${new Date(endDate).toLocaleDateString('en-IE', { month: 'short', day: 'numeric', year: 'numeric' })}`;

    return {
      periodLabel,
      startDate,
      endDate,
      calendarYear: endYear,
      companySettings: defaultComp,
      statutoryDueDate,
      rosDueDate,
      intake: {
        boxT1: Math.round(boxT1 * 100) / 100,
        grossTurnover: Math.round(grossTurnover * 100) / 100,
        netTurnover: Math.round(netTurnover * 100) / 100,
        rateSchedule: {
          standard23: {
            rateLabel: 'Standard Rate (23%)',
            ratePercentage: 23,
            netTurnover: Math.round(stdTurnover * 100) / 100,
            vatAmount: Math.round(stdVAT * 100) / 100,
            grossAmount: Math.round((stdTurnover + stdVAT) * 100) / 100
          },
          reduced135: {
            rateLabel: 'Reduced Rate (13.5%)',
            ratePercentage: 13.5,
            netTurnover: Math.round(redTurnover * 100) / 100,
            vatAmount: Math.round(redVAT * 100) / 100,
            grossAmount: Math.round((redTurnover + redVAT) * 100) / 100
          },
          secondReduced9: {
            rateLabel: 'Second Reduced Rate (9%)',
            ratePercentage: 9,
            netTurnover: Math.round(secTurnover * 100) / 100,
            vatAmount: Math.round(secVAT * 100) / 100,
            grossAmount: Math.round((secTurnover + secVAT) * 100) / 100
          },
          zeroRated: {
            rateLabel: 'Zero Rated (0% - Intra-EU / Exports)',
            ratePercentage: 0,
            netTurnover: Math.round(zeroTurnover * 100) / 100,
            vatAmount: 0,
            grossAmount: Math.round(zeroTurnover * 100) / 100
          },
          exempt: {
            rateLabel: 'Exempt Supplies (0%)',
            ratePercentage: 0,
            netTurnover: Math.round(exemptTurnover * 100) / 100,
            vatAmount: 0,
            grossAmount: Math.round(exemptTurnover * 100) / 100
          }
        },
        items: salesItems
      },
      outgoing: {
        boxT2: Math.round(boxT2 * 100) / 100,
        grossPurchases: Math.round(grossPurchases * 100) / 100,
        netPurchases: Math.round(netPurchases * 100) / 100,
        breakdownByCategory,
        items: purchaseItems
      },
      overallDue: {
        status: overallStatus,
        boxT3NetPayable: boxT3,
        boxT4NetRepayable: boxT4,
        netDueAmount: Math.abs(Math.round((boxT1 - boxT2) * 100) / 100)
      },
      statisticalBoxes: {
        boxE1,
        boxE2,
        boxES1,
        boxES2
      }
    };
  }
};
