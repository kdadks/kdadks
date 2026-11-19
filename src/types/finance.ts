import type { CompanySettings } from './invoice';

export interface IncomeCategory {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ManualTransaction {
  id: string;
  transaction_number: string;
  transaction_type: 'income' | 'expense';
  title: string;
  description: string | null;
  category: string | null;
  amount: number;
  tax_amount: number;
  net_amount: number;
  currency: string;
  // Multi-currency fields
  original_currency_code: string;
  original_amount: number | null;
  exchange_rate: number;
  exchange_rate_date: string | null;
  inr_amount: number | null;
  inr_tax_amount: number | null;
  inr_net_amount: number | null;
  is_currency_locked: boolean;
  // Other fields
  transaction_date: string;
  payment_method: string | null;
  payment_reference: string | null;
  bank_account: string | null;
  party_name: string | null;
  party_type: string | null;
  reference_type: string | null;
  reference_id: string | null;
  is_reconciled: boolean;
  reconciled_at: string | null;
  reconciled_by: string | null;
  notes: string | null;
  attachments: string[] | null;
  company_settings_id?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateTransactionData {
  transaction_type: 'income' | 'expense';
  title: string;
  description?: string;
  category?: string;
  amount: number;
  tax_amount?: number;
  net_amount?: number;
  currency?: string;
  // Multi-currency fields
  original_currency_code?: string;
  original_amount?: number;
  exchange_rate?: number;
  exchange_rate_date?: string;
  inr_amount?: number;
  inr_tax_amount?: number;
  inr_net_amount?: number;
  // Other fields
  transaction_date: string;
  payment_method?: string;
  payment_reference?: string;
  bank_account?: string;
  party_name?: string;
  party_type?: string;
  reference_type?: string;
  reference_id?: string;
  notes?: string;
  attachments?: string[];
  company_settings_id?: string | null;
  created_by?: string;
}

export interface FinancialPeriod {
  id: string;
  period_type: 'monthly' | 'quarterly' | 'annual';
  period_name: string;
  start_date: string;
  end_date: string;
  financial_year: string;
  is_closed: boolean;
  closed_at: string | null;
  closed_by: string | null;
  notes: string | null;
  created_at: string;
}

export interface FinancialSummary {
  period: string;
  startDate: string;
  endDate: string;
  income: {
    invoices: number;
    manualIncome: number;
    total: number;
    tax?: number;
    gross?: number;
    breakdown: { label: string; amount: number }[];
  };
  capital: {
    total: number;
    breakdown: { label: string; amount: number }[];
  };
  expenses: {
    operationalExpenses: number;
    salaries: number;
    bonuses: number;
    manualExpenses: number;
    total: number;
    tax?: number;
    breakdown: { label: string; amount: number }[];
  };
  taxLiability?: {
    outputTax: number;
    inputTax: number;
    netTaxPayable: number;
  };
  netProfit: number;
  profitMargin: number;
  cashFlow: {
    inflow: number;
    outflow: number;
    net: number;
  };
}

export interface FinancialTransaction {
  source_type: string;
  source_id: string;
  reference_number: string;
  transaction_date: string;
  party_name: string;
  party_type: string;
  gross_amount: number;
  tax_amount: number;
  net_amount: number;
  currency: string;
  description: string;
  category?: string;
}

export interface FinancialHealth {
  currentRatio: number;
  profitMargin: number;
  monthOverMonthGrowth: number;
  yearToDateProfit: number;
  averageMonthlyRevenue: number;
  averageMonthlyExpense: number;
  pendingReceivables: number;
  pendingPayables: number;
}

export interface FinanceReportPDFOptions {
  summary: FinancialSummary;
  health: FinancialHealth | null;
  incomeTransactions: FinancialTransaction[];
  expenseTransactions: FinancialTransaction[];
  companySettings: CompanySettings;
  periodLabel: string;
  startDate: string;
  endDate: string;
  isIrish?: boolean;
  currency?: string;
  action?: 'download' | 'preview';
}

// ==================== INDIAN GST REPORTING TYPES (GSTR-3B) ====================

export interface GSTReportItem {
  id: string;
  date: string;
  reference_number: string;
  party_name: string;
  party_gstin?: string;
  party_state?: string;
  place_of_supply?: string;
  supply_type: 'intra-state' | 'inter-state' | 'export';
  taxable_amount: number;
  igst_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  total_tax: number;
  total_amount: number;
  category?: string;
  hsn_code?: string;
}

export interface GSTTable31Supplies {
  nature_of_supplies: string;
  table_reference: string;
  taxable_value: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  total_tax: number;
}

export interface GSTTable4ITC {
  details: string;
  table_reference: string;
  taxable_value: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  total_itc: number;
}

export interface GSTTable61Payment {
  description: string;
  tax_payable: number;
  paid_via_itc: number;
  tax_paid_in_cash: number;
  balance_credit_carried_forward: number;
}

export interface GSTReportSummary {
  periodLabel: string;
  startDate: string;
  endDate: string;
  financialYear: string;
  companySettings: CompanySettings;
  statutoryDueDate: string;

  // 1. Intake: Outward Supplies & Output Tax Liability
  intake: {
    totalTaxableValue: number;
    totalOutputTax: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
    table31: {
      outwardTaxable: GSTTable31Supplies; // Table 3.1(a)
      zeroRated: GSTTable31Supplies;      // Table 3.1(b)
      nilRatedExempt: GSTTable31Supplies; // Table 3.1(c) & (e)
      inwardReverseCharge: GSTTable31Supplies; // Table 3.1(d)
      total: GSTTable31Supplies;
    };
    items: GSTReportItem[];
  };

  // 2. Outgoing: Inward Supplies & Eligible Input Tax Credit (ITC)
  outgoing: {
    totalTaxableValue: number;
    totalEligibleITC: number;
    igst: number;
    cgst: number;
    sgst: number;
    cess: number;
    table4: {
      allOtherITC: GSTTable4ITC;     // Table 4(A)(5) All other ITC
      importServices: GSTTable4ITC;  // Table 4(A)(2) Import of services
      reverseCharge: GSTTable4ITC;   // Table 4(A)(3) Inward supplies liable to reverse charge
      itcReversed: GSTTable4ITC;     // Table 4(B) ITC Reversed
      netEligibleITC: GSTTable4ITC;  // Table 4(C) Net ITC Available
    };
    items: GSTReportItem[];
  };

  // 3. Overall Due: Tax Payable in Cash vs ITC Carried Forward (Table 6.1)
  overallDue: {
    status: 'payable' | 'credit_carried_forward' | 'nil';
    totalNetPayable: number;
    totalCreditCarriedForward: number;
    igst: GSTTable61Payment;
    cgst: GSTTable61Payment;
    sgst: GSTTable61Payment;
    cess: GSTTable61Payment;
    total: GSTTable61Payment;
  };
}

export interface GSTReportPDFOptions {
  report: GSTReportSummary;
  companySettings: CompanySettings;
  action?: 'download' | 'preview';
}

// ==================== IRISH VAT REPORTING TYPES (VAT 3) ====================

export interface VATSaleItem {
  id: string;
  date: string;
  reference_number: string;
  customer_name: string;
  vat_number?: string;
  country_code: string;
  destination_type: 'domestic' | 'intra-eu' | 'export-non-eu';
  rate_percentage: number;
  net_amount: number;
  vat_amount: number;
  gross_amount: number;
  description?: string;
}

export interface VATPurchaseItem {
  id: string;
  date: string;
  reference_number: string;
  vendor_name: string;
  vat_number?: string;
  category: string;
  origin_type: 'domestic' | 'intra-eu' | 'import-non-eu';
  net_amount: number;
  vat_amount: number;
  gross_amount: number;
  description?: string;
}

export interface VATRateScheduleItem {
  rateLabel: string;
  ratePercentage: number;
  netTurnover: number;
  vatAmount: number;
  grossAmount: number;
}

export interface VATStatisticalBoxes {
  boxE1: number;  // Total value of goods sent to other EU Member States
  boxE2: number;  // Total value of goods received from other EU Member States
  boxES1: number; // Total value of qualifying services supplied to other EU Member States (VIES)
  boxES2: number; // Total value of qualifying services received from other EU Member States (Reverse Charge)
}

export interface VATReportSummary {
  periodLabel: string;
  startDate: string;
  endDate: string;
  calendarYear: number;
  companySettings: CompanySettings;
  statutoryDueDate: string;
  rosDueDate: string;

  // 1. Intake: Box T1 - VAT on Sales / Outward Supplies
  intake: {
    boxT1: number; // Official Box T1 value
    grossTurnover: number;
    netTurnover: number;
    rateSchedule: {
      standard23: VATRateScheduleItem;
      reduced135: VATRateScheduleItem;
      secondReduced9: VATRateScheduleItem;
      zeroRated: VATRateScheduleItem;
      exempt: VATRateScheduleItem;
    };
    items: VATSaleItem[];
  };

  // 2. Outgoing: Box T2 - VAT on Purchases / Allowable Deductible Input VAT
  outgoing: {
    boxT2: number; // Official Box T2 value
    grossPurchases: number;
    netPurchases: number;
    breakdownByCategory: { category: string; netAmount: number; vatAmount: number }[];
    items: VATPurchaseItem[];
  };

  // 3. Overall Due: Box T3 Net VAT Payable / Box T4 Net VAT Repayable
  overallDue: {
    status: 'payable' | 'repayable' | 'nil';
    boxT3NetPayable: number;    // When T1 > T2: T1 - T2
    boxT4NetRepayable: number;  // When T2 > T1: T2 - T1
    netDueAmount: number;       // Absolute difference
  };

  // 4. Intra-EU & International Statistical Returns
  statisticalBoxes: VATStatisticalBoxes;
}

export interface VATReportPDFOptions {
  report: VATReportSummary;
  companySettings: CompanySettings;
  action?: 'download' | 'preview';
}

