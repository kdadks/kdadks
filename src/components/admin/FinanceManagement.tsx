import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  TrendingUp, TrendingDown, DollarSign, PieChart, Download,
  ArrowUpRight, ArrowDownRight,
  CreditCard, FileText, Receipt, Users, AlertTriangle,
  BarChart3, Wallet, RefreshCw, Eye, ChevronLeft, ChevronRight, ShieldCheck,
  Landmark
} from 'lucide-react';
import {
  financeService,
  FinancialSummary,
  FinancialHealth,
  FinancialTransaction,
  GSTReportSummary,
  VATReportSummary
} from '../../services/financeService';
import { invoiceService } from '../../services/invoiceService';
import type { CompanySettings } from '../../types/invoice';
import { useToast } from '../ui/ToastProvider';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import ConfirmDialog from '../ui/ConfirmDialog';
import { useCompanyContext } from '../../contexts/CompanyContext';
import { generateFinanceReportPDF } from '../../utils/financeReportPDFGenerator';
import { generateGSTReportPDF } from '../../utils/gstReportPDFGenerator';
import { generateVATReportPDF } from '../../utils/vatReportPDFGenerator';
import { DocumentPreviewModal } from '../shared/DocumentPreviewModal';

type ViewType = 'dashboard' | 'transactions' | 'reports' | 'gst' | 'vat';
type PeriodType = 'monthly' | 'quarterly' | 'yearly';

const transactionTypeColors: Record<string, string> = {
  income: 'bg-green-100 text-green-800',
  expense: 'bg-red-100 text-red-800'
};

const sourceColors: Record<string, { bg: string; text: string; icon: React.ComponentType<{ className?: string }> }> = {
  invoice: { bg: 'bg-blue-100', text: 'text-blue-700', icon: FileText },
  expense: { bg: 'bg-orange-100', text: 'text-orange-700', icon: Receipt },
  salary: { bg: 'bg-purple-100', text: 'text-purple-700', icon: Users },
  bonus: { bg: 'bg-pink-100', text: 'text-pink-700', icon: DollarSign },
  manual: { bg: 'bg-gray-100', text: 'text-gray-700', icon: CreditCard }
};

export const getCompanyCurrency = (comp: CompanySettings | null): string => {
  if (!comp) return 'INR';
  if (comp.country?.currency_code) return comp.country.currency_code;
  const cCode = comp.country?.code?.toUpperCase();
  if (cCode === 'IE' || cCode === 'IRL') return 'EUR';
  if (cCode === 'IN' || cCode === 'IND') return 'INR';
  if (cCode === 'US' || cCode === 'USA') return 'USD';
  if (cCode === 'GB' || cCode === 'GBR') return 'GBP';
  if (cCode === 'AE' || cCode === 'ARE') return 'AED';
  return 'INR';
};

const formatCurrency = (amount: number, currencyCode: string = 'INR') => {
  const code = (currencyCode || 'INR').toUpperCase();
  const localeMap: Record<string, string> = {
    INR: 'en-IN',
    EUR: 'en-IE',
    USD: 'en-US',
    GBP: 'en-GB',
    AED: 'en-AE',
  };
  const locale = localeMap[code] || 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 2
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
};

const formatDate = (date: string, isIrish: boolean = false) => {
  return new Date(date).toLocaleDateString(isIrish ? 'en-IE' : 'en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

interface FinanceManagementProps {
  initialTab?: ViewType;
}

const FinanceManagement: React.FC<FinanceManagementProps> = ({ initialTab }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { showError, showSuccess } = useToast();
  const { dialogProps } = useConfirmDialog();
  const { selectedCompany } = useCompanyContext();

  const isIrishEntity = Boolean(
    selectedCompany?.country?.code === 'IE' ||
    selectedCompany?.country?.code === 'IRL' ||
    selectedCompany?.country_id === 'IE' ||
    selectedCompany?.country_id === 'IRL' ||
    selectedCompany?.cro_number ||
    selectedCompany?.vat_number
  );

  const determineInitialView = (): ViewType => {
    if (initialTab) {
      if (initialTab === 'gst' && isIrishEntity) return 'vat';
      if (initialTab === 'vat' && !isIrishEntity) return 'gst';
      return initialTab;
    }
    const path = location.pathname;
    if (path === '/admin/finance/gst' || path === '/admin/gst') {
      return isIrishEntity ? 'vat' : 'gst';
    }
    if (path === '/admin/finance/vat' || path === '/admin/vat') {
      return isIrishEntity ? 'vat' : 'gst';
    }
    return 'dashboard';
  };

  const activeCurrency = getCompanyCurrency(selectedCompany);
  const fmtCurr = (amount: number, currencyCode?: string) => formatCurrency(amount, currencyCode || activeCurrency);
  const [activeView, setActiveView] = useState<ViewType>(determineInitialView);
  const [loading, setLoading] = useState(true);
  const [periodType, setPeriodType] = useState<PeriodType>('monthly');

  // Multi-Country Financial Year Helpers:
  // For Irish entities: Financial year is the calendar year (Jan 1 to Dec 31)
  // For Indian entities: Financial year starts April 1 and ends March 31 of next year
  const getCurrentFinancialYear = (isIrish: boolean = isIrishEntity) => {
    const today = new Date();
    if (isIrish) {
      return today.getFullYear();
    }
    return today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  };

  const getCurrentFYQuarter = (isIrish: boolean = isIrishEntity) => {
    const today = new Date();
    const month = today.getMonth(); // 0-11
    if (isIrish) {
      // Q1 = Jan-Mar (0-2), Q2 = Apr-Jun (3-5), Q3 = Jul-Sep (6-8), Q4 = Oct-Dec (9-11)
      return Math.floor(month / 3) + 1;
    }
    // FY Quarters: Q1 = Apr-Jun (3-5), Q2 = Jul-Sep (6-8), Q3 = Oct-Dec (9-11), Q4 = Jan-Mar (0-2)
    if (month >= 3 && month <= 5) return 1;
    if (month >= 6 && month <= 8) return 2;
    if (month >= 9 && month <= 11) return 3;
    return 4; // Jan-Mar
  };

  const getCurrentFYMonth = (isIrish: boolean = isIrishEntity) => {
    const today = new Date();
    const month = today.getMonth(); // 0-11
    if (isIrish) {
      // Calendar Months: 1 = Jan, 12 = Dec
      return month + 1;
    }
    // FY Months: 1 = April, 2 = May, ..., 12 = March
    return month >= 3 ? month - 2 : month + 10;
  };

  const [selectedYear, setSelectedYear] = useState(() => getCurrentFinancialYear(isIrishEntity));
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentFYMonth(isIrishEntity));
  const [selectedQuarter, setSelectedQuarter] = useState(() => getCurrentFYQuarter(isIrishEntity));

  // Sync route and initialTab props
  useEffect(() => {
    if (initialTab) {
      const targetTab = (initialTab === 'gst' && isIrishEntity) ? 'vat' : (initialTab === 'vat' && !isIrishEntity) ? 'gst' : initialTab;
      setActiveView(targetTab);
    } else {
      const path = location.pathname;
      if (path === '/admin/finance/gst' || path === '/admin/gst') {
        setActiveView(isIrishEntity ? 'vat' : 'gst');
      } else if (path === '/admin/finance/vat' || path === '/admin/vat') {
        setActiveView(isIrishEntity ? 'vat' : 'gst');
      }
    }
  }, [initialTab, location.pathname, isIrishEntity]);

  // Sync FY periods and tax view whenever selectedCompany or isIrishEntity changes
  useEffect(() => {
    setSelectedYear(getCurrentFinancialYear(isIrishEntity));
    setSelectedMonth(getCurrentFYMonth(isIrishEntity));
    setSelectedQuarter(getCurrentFYQuarter(isIrishEntity));
    if (activeView === 'gst' && isIrishEntity) {
      setActiveView('vat');
      if (location.pathname.includes('/gst')) {
        navigate('/admin/finance/vat', { replace: true });
      }
    } else if (activeView === 'vat' && !isIrishEntity) {
      setActiveView('gst');
      if (location.pathname.includes('/vat')) {
        navigate('/admin/finance/gst', { replace: true });
      }
    }
  }, [selectedCompany?.id, isIrishEntity]);

  const handleTabChange = (tabId: ViewType) => {
    setActiveView(tabId);
    setTaxTabRegister('summary');
    if (tabId === 'gst') {
      navigate('/admin/finance/gst');
    } else if (tabId === 'vat') {
      navigate('/admin/finance/vat');
    } else {
      if (location.pathname !== '/admin/finance') {
        navigate('/admin/finance');
      }
    }
  };

  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [health, setHealth] = useState<FinancialHealth | null>(null);
  const [incomeTransactions, setIncomeTransactions] = useState<FinancialTransaction[]>([]);
  const [expenseTransactions, setExpenseTransactions] = useState<FinancialTransaction[]>([]);
  const [monthlyTrend, setMonthlyTrend] = useState<{ month: string; income: number; expenses: number; profit: number }[]>([]);

  // Statutory Tax Reporting state (GST for Indian entity, VAT for Irish entity)
  const [gstData, setGstData] = useState<GSTReportSummary | null>(null);
  const [vatData, setVatData] = useState<VATReportSummary | null>(null);
  const [taxTabRegister, setTaxTabRegister] = useState<'summary' | 'intake' | 'outgoing'>('summary');
  const [taxPdfGenerating, setTaxPdfGenerating] = useState(false);

  const [transactionFilters, setTransactionFilters] = useState({
    type: '',
    source: ''
  });
  const [txPage, setTxPage] = useState(1);
  const TX_PER_PAGE = 20;

  // PDF Report states & modal preview
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFilename, setPreviewFilename] = useState<string>('');
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadDashboardData();
    loadCompanySettings();
  }, [selectedYear, selectedMonth, selectedQuarter, periodType, selectedCompany]);

  // Convert FY month (1=Apr, 12=Mar) to calendar month and year for Indian FY
  const fyMonthToCalendar = (fyMonth: number, fyStartYear: number) => {
    // fyMonth: 1=Apr, 2=May, ..., 9=Dec, 10=Jan, 11=Feb, 12=Mar
    if (fyMonth <= 9) {
      // Apr (1) to Dec (9) - same year as FY start
      return { month: fyMonth + 3, year: fyStartYear }; // Apr=4, May=5, ..., Dec=12
    } else {
      // Jan (10) to Mar (12) - next year
      return { month: fyMonth - 9, year: fyStartYear + 1 }; // Jan=1, Feb=2, Mar=3
    }
  };

  const getDateRange = () => {
    let startDate: string, endDate: string;

    if (isIrishEntity) {
      // Irish Accounting Period: Calendar year / quarters / months (Jan 1 to Dec 31)
      if (periodType === 'yearly') {
        startDate = `${selectedYear}-01-01`;
        endDate = `${selectedYear}-12-31`;
      } else if (periodType === 'quarterly') {
        if (selectedQuarter === 1) {
          startDate = `${selectedYear}-01-01`;
          endDate = `${selectedYear}-03-31`;
        } else if (selectedQuarter === 2) {
          startDate = `${selectedYear}-04-01`;
          endDate = `${selectedYear}-06-30`;
        } else if (selectedQuarter === 3) {
          startDate = `${selectedYear}-07-01`;
          endDate = `${selectedYear}-09-30`;
        } else {
          startDate = `${selectedYear}-10-01`;
          endDate = `${selectedYear}-12-31`;
        }
      } else {
        startDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;
        const lastDay = new Date(selectedYear, selectedMonth, 0).getDate();
        endDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${lastDay}`;
      }
    } else {
      // Indian Financial Year: April 1 of selectedYear to March 31 of selectedYear+1
      if (periodType === 'yearly') {
        startDate = `${selectedYear}-04-01`;
        endDate = `${selectedYear + 1}-03-31`;
      } else if (periodType === 'quarterly') {
        if (selectedQuarter === 1) {
          startDate = `${selectedYear}-04-01`;
          endDate = `${selectedYear}-06-30`;
        } else if (selectedQuarter === 2) {
          startDate = `${selectedYear}-07-01`;
          endDate = `${selectedYear}-09-30`;
        } else if (selectedQuarter === 3) {
          startDate = `${selectedYear}-10-01`;
          endDate = `${selectedYear}-12-31`;
        } else {
          // Q4: Jan-Mar of next year
          startDate = `${selectedYear + 1}-01-01`;
          endDate = `${selectedYear + 1}-03-31`;
        }
      } else {
        // Monthly: Convert FY month to calendar month
        const { month, year } = fyMonthToCalendar(selectedMonth, selectedYear);
        startDate = `${year}-${String(month).padStart(2, '0')}-01`;
        const lastDay = new Date(year, month, 0).getDate();
        endDate = `${year}-${String(month).padStart(2, '0')}-${lastDay}`;
      }
    }

    return { startDate, endDate };
  };

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const { startDate, endDate } = getDateRange();
      console.log('📊 Finance Dashboard: Loading data for period', { periodType, startDate, endDate, selectedYear, selectedMonth, selectedQuarter, companyId: selectedCompany?.id, isIrishEntity });

      const [summaryData, healthData, incomeData, expenseData, trendData] = await Promise.all([
        financeService.getFinancialSummary(startDate, endDate, undefined, selectedCompany?.id),
        financeService.getFinancialHealth(selectedCompany?.id),
        financeService.getIncomeData(startDate, endDate, selectedCompany?.id),
        financeService.getExpenseData(startDate, endDate, selectedCompany?.id),
        financeService.getMonthlyTrend(12, selectedCompany?.id)
      ]);

      console.log('📊 Finance Dashboard: Data loaded', {
        periodType,
        companyId: selectedCompany?.id,
        dateRange: { startDate, endDate },
        incomeTotal: summaryData.income.total,
        expenseTotal: summaryData.expenses.total,
        incomeCount: incomeData.length,
        expenseCount: expenseData.length
      });

      setSummary(summaryData);
      setHealth(healthData);
      setIncomeTransactions(incomeData);
      setExpenseTransactions(expenseData);
      setMonthlyTrend(trendData);

      // Load statutory tax data in parallel
      if (isIrishEntity) {
        try {
          const vatReport = await financeService.getVATReport(startDate, endDate, selectedCompany?.id);
          setVatData(vatReport);
        } catch (vatErr) {
          console.warn('Could not load VAT report data:', vatErr);
        }
      } else {
        try {
          const gstReport = await financeService.getGSTReport(startDate, endDate, selectedCompany?.id);
          setGstData(gstReport);
        } catch (gstErr) {
          console.warn('Could not load GST report data:', gstErr);
        }
      }
    } catch (error) {
      console.error('Error loading dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadCompanySettings = async () => {
    try {
      if (selectedCompany) {
        setCompanySettings(selectedCompany);
      } else {
        const companies = await invoiceService.getCompanySettings();
        const defaultCompany = companies.find(c => c.is_default) || companies[0];
        setCompanySettings(defaultCompany || null);
      }
    } catch (error) {
      console.error('Error loading company settings:', error);
    }
  };

  // Statutory Tax Return PDF Generation (GSTR-3B for India / VAT 3 for Ireland)
  const handleGenerateTaxPDF = async (action: 'download' | 'preview') => {
    if (isIrishEntity) {
      if (!vatData) {
        showError('VAT return data is not ready. Please refresh.');
        return;
      }
      setTaxPdfGenerating(true);
      try {
        const result = await generateVATReportPDF({
          report: vatData,
          companySettings: companySettings || vatData.companySettings,
          action
        });
        if (action === 'download') {
          result.save();
          showSuccess('Revenue Ireland Form VAT 3 Return PDF downloaded successfully');
        } else {
          setPreviewUrl(result.url);
          setPreviewFilename(result.filename);
          setShowPreviewModal(true);
        }
      } catch (err: any) {
        console.error('VAT PDF Generation Error:', err);
        showError(err.message || 'Failed to generate VAT 3 Return PDF');
      } finally {
        setTaxPdfGenerating(false);
      }
    } else {
      if (!gstData) {
        showError('GST return data is not ready. Please refresh.');
        return;
      }
      setTaxPdfGenerating(true);
      try {
        const result = await generateGSTReportPDF({
          report: gstData,
          companySettings: companySettings || gstData.companySettings,
          action
        });
        if (action === 'download') {
          result.save();
          showSuccess('Form GSTR-3B Statutory Tax Return PDF downloaded successfully');
        } else {
          setPreviewUrl(result.url);
          setPreviewFilename(result.filename);
          setShowPreviewModal(true);
        }
      } catch (err: any) {
        console.error('GST PDF Generation Error:', err);
        showError(err.message || 'Failed to generate GSTR-3B Return PDF');
      } finally {
        setTaxPdfGenerating(false);
      }
    }
  };

  // PDF Generation functions using corporate multi-country generator
  const handleGenerateFinanceReportPDF = async (action: 'download' | 'preview') => {
    if (!summary || !companySettings) {
      showError('Please ensure data is loaded and company settings are configured.');
      return;
    }

    setPdfGenerating(true);
    try {
      const { startDate, endDate } = getDateRange();
      const result = await generateFinanceReportPDF({
        summary,
        health,
        incomeTransactions,
        expenseTransactions,
        companySettings,
        periodLabel: getPeriodLabel(),
        startDate,
        endDate,
        isIrish: isIrishEntity,
        currency: activeCurrency,
        action
      });

      if (action === 'download') {
        showSuccess('Financial Report PDF downloaded successfully');
      } else {
        setPreviewUrl(result.url);
        setPreviewFilename(result.filename);
        setShowPreviewModal(true);
      }
    } catch (error) {
      console.error('Error generating PDF:', error);
      showError('Failed to generate PDF report');
    } finally {
      setPdfGenerating(false);
    }
  };

  // Combined transactions for the all transactions view
  // Dynamic category breakdowns from actual transaction data
  const getIncomeBreakdown = (): { label: string; amount: number }[] => {
    const groups: Record<string, number> = {};
    incomeTransactions.forEach(t => {
      // Exclude capital - it is tracked separately
      if (t.source_type !== 'invoice' && t.category === 'Capital') return;
      const label = t.source_type === 'invoice'
        ? 'Invoice Revenue'
        : (t.category || 'Other Income');
      groups[label] = (groups[label] || 0) + t.net_amount;
    });
    return Object.entries(groups)
      .filter(([, amt]) => amt > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([label, amount]) => ({ label, amount }));
  };

  const getCapitalBreakdown = (): { label: string; amount: number }[] => {
    let total = 0;
    incomeTransactions.forEach(t => {
      if (t.source_type !== 'invoice' && t.category === 'Capital') {
        total += t.net_amount;
      }
    });
    return total > 0 ? [{ label: 'Capital', amount: total }] : [];
  };

  const getExpenseBreakdown = (): { label: string; amount: number }[] => {
    const sourceLabels: Record<string, string> = {
      salary: 'Salaries',
      bonus: 'Bonuses',
      expense: 'Operational Expenses',
      manual: 'Other Expenses',
    };
    const groups: Record<string, number> = {};
    expenseTransactions.forEach(t => {
      const label = t.category || sourceLabels[t.source_type] || t.source_type;
      groups[label] = (groups[label] || 0) + t.net_amount;
    });
    return Object.entries(groups)
      .filter(([, amt]) => amt > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([label, amount]) => ({ label, amount }));
  };

  // Colour palette cycling for breakdown rows
  const breakdownColors = [
    'bg-blue-100 text-blue-700',
    'bg-green-100 text-green-700',
    'bg-purple-100 text-purple-700',
    'bg-orange-100 text-orange-700',
    'bg-pink-100 text-pink-700',
    'bg-indigo-100 text-indigo-700',
    'bg-teal-100 text-teal-700',
    'bg-yellow-100 text-yellow-700',
    'bg-red-100 text-red-700',
    'bg-gray-100 text-gray-700',
  ];

  const getAllTransactions = () => {
    const all: (FinancialTransaction & { transactionType: 'income' | 'expense' })[] = [];
    
    incomeTransactions.forEach(t => {
      all.push({ ...t, transactionType: 'income' });
    });
    
    expenseTransactions.forEach(t => {
      all.push({ ...t, transactionType: 'expense' });
    });
    
    return all.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
  };

  // Filter transactions
  const filteredTransactions = getAllTransactions().filter(t => {
    if (transactionFilters.type && t.transactionType !== transactionFilters.type) return false;
    if (transactionFilters.source && t.source_type !== transactionFilters.source) return false;
    return true;
  });

  // Dynamic source options from actual transaction data
  const dynamicSources = Array.from(
    new Set(getAllTransactions().map(t => t.source_type).filter(Boolean))
  ).sort();

  // Paginated slice
  const txTotalPages = Math.max(1, Math.ceil(filteredTransactions.length / TX_PER_PAGE));
  const paginatedTransactions = filteredTransactions.slice((txPage - 1) * TX_PER_PAGE, txPage * TX_PER_PAGE);

  // Month names for display
  const calendarMonthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fyMonthNames = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];

  const getPeriodLabel = () => {
    if (isIrishEntity) {
      if (periodType === 'yearly') {
        return `FY ${selectedYear} (Jan - Dec)`;
      }
      if (periodType === 'quarterly') {
        const qNames = ['Jan - Mar', 'Apr - Jun', 'Jul - Sep', 'Oct - Dec'];
        return `Q${selectedQuarter} ${selectedYear} (${qNames[selectedQuarter - 1]})`;
      }
      return `${calendarMonthNames[selectedMonth - 1]} ${selectedYear}`;
    }

    // Indian Financial Year
    if (periodType === 'yearly') {
      // Format: FY 2025-26
      return `FY ${selectedYear}-${String(selectedYear + 1).slice(-2)}`;
    }
    if (periodType === 'quarterly') {
      const qNames = ['Apr - Jun', 'Jul - Sep', 'Oct - Dec', 'Jan - Mar'];
      // Format: Q1 FY 2025-26
      return `Q${selectedQuarter} FY ${selectedYear}-${String(selectedYear + 1).slice(-2)} (${qNames[selectedQuarter - 1]})`;
    }
    // Monthly: Show month name and appropriate year
    const { year } = fyMonthToCalendar(selectedMonth, selectedYear);
    return `${fyMonthNames[selectedMonth - 1]} ${year}`;
  };

  const navigatePeriod = (direction: 'prev' | 'next') => {
    if (periodType === 'yearly') {
      setSelectedYear(prev => direction === 'prev' ? prev - 1 : prev + 1);
    } else if (periodType === 'quarterly') {
      if (direction === 'prev') {
        if (selectedQuarter === 1) {
          setSelectedQuarter(4);
          setSelectedYear(prev => prev - 1);
        } else {
          setSelectedQuarter(prev => prev - 1);
        }
      } else {
        if (selectedQuarter === 4) {
          setSelectedQuarter(1);
          setSelectedYear(prev => prev + 1);
        } else {
          setSelectedQuarter(prev => prev + 1);
        }
      }
    } else {
      // Monthly navigation (1 to 12)
      if (direction === 'prev') {
        if (selectedMonth === 1) {
          setSelectedMonth(12);
          setSelectedYear(prev => prev - 1);
        } else {
          setSelectedMonth(prev => prev - 1);
        }
      } else {
        if (selectedMonth === 12) {
          setSelectedMonth(1);
          setSelectedYear(prev => prev + 1);
        } else {
          setSelectedMonth(prev => prev + 1);
        }
      }
    }
  };

  // Calculate health score
  const getHealthScore = (health: FinancialHealth) => {
    let score = 50; // Base score
    
    // Profit margin contribution (up to 25 points)
    if (health.profitMargin > 20) score += 25;
    else if (health.profitMargin > 10) score += 20;
    else if (health.profitMargin > 0) score += 10;
    else score -= 10;
    
    // MoM growth contribution (up to 15 points)
    if (health.monthOverMonthGrowth > 10) score += 15;
    else if (health.monthOverMonthGrowth > 0) score += 10;
    else if (health.monthOverMonthGrowth > -10) score += 5;
    
    // Current ratio contribution (up to 10 points)
    if (health.currentRatio > 2) score += 10;
    else if (health.currentRatio > 1) score += 5;
    
    return Math.min(100, Math.max(0, score));
  };

  const getHealthStatus = (score: number) => {
    if (score >= 80) return 'excellent';
    if (score >= 60) return 'good';
    if (score >= 40) return 'fair';
    return 'poor';
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-green-600" />
            Finance Management
          </h1>
          <p className="text-gray-600 mt-1">Track income, expenses, and financial health</p>
        </div>
      </div>

      {/* Period Selector */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-700">Period Type:</span>
            <select
              value={periodType}
              onChange={(e) => setPeriodType(e.target.value as PeriodType)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigatePeriod('prev')}
              className="p-2 hover:bg-gray-100 rounded-lg"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="text-lg font-semibold text-gray-900 min-w-[150px] text-center">
              {getPeriodLabel()}
            </span>
            <button
              onClick={() => navigatePeriod('next')}
              className="p-2 hover:bg-gray-100 rounded-lg"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          <button
            onClick={loadDashboardData}
            className="flex items-center gap-2 px-3 py-2 text-gray-700 hover:bg-gray-100 rounded-lg ml-auto"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* View Tabs */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="border-b border-gray-200">
          <nav className="flex -mb-px overflow-x-auto">
            {[
              { id: 'dashboard' as ViewType, label: 'Dashboard', icon: PieChart },
              { id: 'transactions' as ViewType, label: 'All Transactions', icon: FileText },
              { id: 'reports' as ViewType, label: isIrishEntity ? 'P&L Reports (Irish Law)' : 'P&L Reports (Indian Law)', icon: BarChart3 },
              ...(isIrishEntity
                ? [{ id: 'vat' as ViewType, label: 'VAT Reporting (VAT 3)', icon: Landmark }]
                : [{ id: 'gst' as ViewType, label: 'GST Reporting (GSTR-3B)', icon: Landmark }])
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={`flex items-center gap-2 px-6 py-4 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                    activeView === tab.id
                      ? 'border-green-600 text-green-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4">
          {loading ? (
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600"></div>
            </div>
          ) : (
            <>
              {/* Dashboard View */}
              {activeView === 'dashboard' && summary && health && (
                <div className="space-y-6">
                  {/* Financial Health Card */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="md:col-span-4 bg-gradient-to-r from-green-600 to-green-700 rounded-xl p-6 text-white">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-lg font-semibold opacity-90">Financial Health Score</h3>
                          <div className="flex items-center gap-4 mt-2">
                            <span className="text-5xl font-bold">{getHealthScore(health)}</span>
                            <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                              getHealthStatus(getHealthScore(health)) === 'excellent' ? 'bg-green-400/30' :
                              getHealthStatus(getHealthScore(health)) === 'good' ? 'bg-green-300/30' :
                              getHealthStatus(getHealthScore(health)) === 'fair' ? 'bg-yellow-400/30' :
                              'bg-red-400/30'
                            }`}>
                              {getHealthStatus(getHealthScore(health)).charAt(0).toUpperCase() + getHealthStatus(getHealthScore(health)).slice(1)}
                            </span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm opacity-75">Profit Margin</p>
                          <p className="text-2xl font-bold">{health.profitMargin.toFixed(1)}%</p>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-4 pt-4 border-t border-white/20">
                        <div>
                          <p className="text-sm opacity-75">Avg Monthly Revenue</p>
                          <p className="text-xl font-semibold">{fmtCurr(health.averageMonthlyRevenue)}</p>
                        </div>
                        <div>
                          <p className="text-sm opacity-75">Avg Monthly Expense</p>
                          <p className="text-xl font-semibold">{fmtCurr(health.averageMonthlyExpense)}</p>
                        </div>
                        <div>
                          <p className="text-sm opacity-75">YTD Profit</p>
                          <p className="text-xl font-semibold">{fmtCurr(health.yearToDateProfit)}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Period Summary Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-green-100 rounded-lg">
                          <ArrowUpRight className="w-5 h-5 text-green-600" />
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 font-medium">Period Income (Net)</p>
                          <p className="text-xl font-bold text-green-600">{fmtCurr(summary.income.total)}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            Gross: {fmtCurr(summary.income.gross || summary.income.total)}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-amber-100 rounded-lg">
                          <Landmark className="w-5 h-5 text-amber-600" />
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 font-medium">Tax Collected ({isIrishEntity ? 'VAT' : 'GST'})</p>
                          <p className="text-xl font-bold text-amber-600">{fmtCurr(summary.income.tax || 0)}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            Net Due: {fmtCurr(summary.taxLiability?.netTaxPayable || summary.income.tax || 0)}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-red-100 rounded-lg">
                          <ArrowDownRight className="w-5 h-5 text-red-600" />
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 font-medium">Period Expenses</p>
                          <p className="text-xl font-bold text-red-600">{fmtCurr(summary.expenses.total)}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            Tax/ITC: {fmtCurr(summary.expenses.tax || 0)}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-blue-100 rounded-lg">
                          <Wallet className="w-5 h-5 text-blue-600" />
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 font-medium">Net Profit (P&L)</p>
                          <p className={`text-xl font-bold ${summary.netProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {fmtCurr(summary.netProfit)}
                          </p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            Margin: {summary.profitMargin.toFixed(1)}%
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-purple-100 rounded-lg">
                          <TrendingUp className="w-5 h-5 text-purple-600" />
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 font-medium">MoM Growth</p>
                          <p className={`text-xl font-bold ${health.monthOverMonthGrowth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {health.monthOverMonthGrowth >= 0 ? '+' : ''}{health.monthOverMonthGrowth.toFixed(1)}%
                          </p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            Health: {getHealthScore(health)}/100
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Income, Capital & Expense Breakdown */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Income Breakdown */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                        <ArrowUpRight className="w-5 h-5 text-green-600" />
                        Income Breakdown
                      </h3>
                      <div className="space-y-3">
                        {(() => {
                          const breakdown = getIncomeBreakdown();
                          if (breakdown.length === 0) {
                            return <p className="text-sm text-gray-400 italic">No income recorded for this period.</p>;
                          }
                          return (
                            <>
                              {breakdown.map(({ label, amount }, i) => (
                                <div key={label} className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <span className={`p-1.5 rounded ${breakdownColors[i % breakdownColors.length].split(' ')[0]}`}>
                                      <TrendingUp className={`w-4 h-4 ${breakdownColors[i % breakdownColors.length].split(' ')[1]}`} />
                                    </span>
                                    <span className="text-sm">{label} (Net)</span>
                                  </div>
                                  <span className="font-medium">{fmtCurr(amount)}</span>
                                </div>
                              ))}
                              {summary.income.tax !== undefined && summary.income.tax > 0 && (
                                <div className="flex items-center justify-between text-amber-700 bg-amber-50 px-2 py-1.5 rounded">
                                  <span className="text-sm font-medium">Tax Collected ({isIrishEntity ? 'VAT' : 'GST'})</span>
                                  <span className="font-semibold">{fmtCurr(summary.income.tax)}</span>
                                </div>
                              )}
                              <div className="flex justify-between font-medium text-green-600 pt-2 border-t border-gray-200">
                                <span>Total Net Revenue</span>
                                <span>{fmtCurr(summary.income.total)}</span>
                              </div>
                              <div className="flex justify-between text-xs text-gray-500 pt-1">
                                <span>Gross Operating Inflow</span>
                                <span>{fmtCurr(summary.income.gross || (summary.income.total + (summary.income.tax || 0)))}</span>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Capital Breakdown */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-blue-600" />
                        Capital
                      </h3>
                      <div className="space-y-3">
                        {(() => {
                          const capitalData = getCapitalBreakdown();
                          if (capitalData.length === 0) {
                            return <p className="text-sm text-gray-400 italic">No capital recorded for this period.</p>;
                          }
                          return capitalData.map(({ label, amount }) => (
                            <div key={label} className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className={`p-1.5 rounded bg-blue-100`}>
                                  <TrendingUp className="w-4 h-4 text-blue-700" />
                                </span>
                                <span className="text-sm">{label}</span>
                              </div>
                              <span className="font-medium">{fmtCurr(amount)}</span>
                            </div>
                          ));
                        })()}
                        {summary.capital.total > 0 && (
                          <div className="flex justify-between font-medium text-blue-600 pt-2 border-t border-gray-200">
                            <span>Total Capital</span>
                            <span>{fmtCurr(summary.capital.total)}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Expense Breakdown */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                        <ArrowDownRight className="w-5 h-5 text-red-600" />
                        Expense Breakdown
                      </h3>
                      <div className="space-y-3">
                        {(() => {
                          const breakdown = getExpenseBreakdown();
                          if (breakdown.length === 0) {
                            return <p className="text-sm text-gray-400 italic">No expenses recorded for this period.</p>;
                          }
                          return breakdown.map(({ label, amount }, i) => (
                            <div key={label} className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className={`p-1.5 rounded ${breakdownColors[i % breakdownColors.length].split(' ')[0]}`}>
                                  <TrendingDown className={`w-4 h-4 ${breakdownColors[i % breakdownColors.length].split(' ')[1]}`} />
                                </span>
                                <span className="text-sm">{label}</span>
                              </div>
                              <span className="font-medium">{fmtCurr(amount)}</span>
                            </div>
                          ));
                        })()}
                        {summary.expenses.total > 0 && (
                          <div className="flex justify-between font-medium text-red-600 pt-2 border-t border-gray-200">
                            <span>Total Expenses</span>
                            <span>{fmtCurr(summary.expenses.total)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Monthly Trend */}
                  {monthlyTrend.length > 0 && (
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <h3 className="text-lg font-semibold text-gray-900 mb-4">Monthly Trend (Last 12 Months)</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead>
                            <tr className="border-b border-gray-200">
                              <th className="text-left py-2 px-3 text-sm font-medium text-gray-600">Month</th>
                              <th className="text-right py-2 px-3 text-sm font-medium text-gray-600">Income</th>
                              <th className="text-right py-2 px-3 text-sm font-medium text-gray-600">Expenses</th>
                              <th className="text-right py-2 px-3 text-sm font-medium text-gray-600">Profit</th>
                            </tr>
                          </thead>
                          <tbody>
                            {monthlyTrend.map((item, index) => (
                              <tr key={index} className="border-b border-gray-100">
                                <td className="py-2 px-3 text-sm">{item.month}</td>
                                <td className="py-2 px-3 text-sm text-right text-green-600">{fmtCurr(item.income)}</td>
                                <td className="py-2 px-3 text-sm text-right text-red-600">{fmtCurr(item.expenses)}</td>
                                <td className={`py-2 px-3 text-sm text-right font-medium ${item.profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  {fmtCurr(item.profit)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Receivables & Payables */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-blue-100 rounded-lg">
                          <ArrowUpRight className="w-5 h-5 text-blue-600" />
                        </div>
                        <div>
                          <p className="text-sm text-gray-600">Pending Receivables</p>
                          <p className="text-xl font-bold text-blue-600">{fmtCurr(health.pendingReceivables)}</p>
                          <p className="text-xs text-gray-500">Unpaid invoices</p>
                        </div>
                      </div>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-orange-100 rounded-lg">
                          <ArrowDownRight className="w-5 h-5 text-orange-600" />
                        </div>
                        <div>
                          <p className="text-sm text-gray-600">Pending Payables</p>
                          <p className="text-xl font-bold text-orange-600">{fmtCurr(health.pendingPayables)}</p>
                          <p className="text-xs text-gray-500">Approved unpaid expenses</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* All Transactions View */}
              {activeView === 'transactions' && (
                <div className="space-y-4">
                  <div className="flex gap-4 flex-wrap">
                    <select
                      value={transactionFilters.type}
                      onChange={(e) => { setTransactionFilters({ ...transactionFilters, type: e.target.value }); setTxPage(1); }}
                      className="px-3 py-2 border border-gray-300 rounded-lg"
                    >
                      <option value="">All Types</option>
                      <option value="income">Income</option>
                      <option value="expense">Expense</option>
                    </select>
                    <select
                      value={transactionFilters.source}
                      onChange={(e) => { setTransactionFilters({ ...transactionFilters, source: e.target.value }); setTxPage(1); }}
                      className="px-3 py-2 border border-gray-300 rounded-lg"
                    >
                      <option value="">All Sources</option>
                      {dynamicSources.map(src => (
                        <option key={src} value={src}>{src.charAt(0).toUpperCase() + src.slice(1)}</option>
                      ))}
                    </select>
                    <span className="ml-auto text-sm text-gray-500 self-center">
                      {filteredTransactions.length} transaction{filteredTransactions.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-gray-200">
                          <th className="text-left py-3 px-4 text-sm font-medium text-gray-600">Date</th>
                          <th className="text-left py-3 px-4 text-sm font-medium text-gray-600">Reference</th>
                          <th className="text-left py-3 px-4 text-sm font-medium text-gray-600">Description</th>
                          <th className="text-center py-3 px-4 text-sm font-medium text-gray-600">Type</th>
                          <th className="text-center py-3 px-4 text-sm font-medium text-gray-600">Source</th>
                          <th className="text-right py-3 px-4 text-sm font-medium text-gray-600">Net Amount</th>
                          <th className="text-right py-3 px-4 text-sm font-medium text-gray-600">Tax</th>
                          <th className="text-right py-3 px-4 text-sm font-medium text-gray-600">Gross Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedTransactions.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="text-center py-12 text-gray-500">
                              No transactions found
                            </td>
                          </tr>
                        ) : (
                          paginatedTransactions.map((transaction, index) => (
                            <tr key={`${transaction.source_id}-${index}`} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="py-3 px-4 text-sm">{formatDate(transaction.transaction_date)}</td>
                              <td className="py-3 px-4">
                                <span className="font-mono text-sm">{transaction.reference_number || '-'}</span>
                              </td>
                              <td className="py-3 px-4">
                                <p className="text-sm text-gray-900">{transaction.description}</p>
                                {transaction.category && (
                                  <p className="text-xs text-gray-500">{transaction.category}</p>
                                )}
                              </td>
                              <td className="py-3 px-4 text-center">
                                <span className={`px-2 py-1 text-xs font-medium rounded-full ${transactionTypeColors[transaction.transactionType]}`}>
                                  {transaction.transactionType}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-center">
                                <span className={`px-2 py-1 text-xs font-medium rounded-full ${sourceColors[transaction.source_type]?.bg || 'bg-gray-100'} ${sourceColors[transaction.source_type]?.text || 'text-gray-700'}`}>
                                  {transaction.source_type}
                                </span>
                              </td>
                              <td className={`py-3 px-4 text-right font-medium ${
                                transaction.transactionType === 'income' ? 'text-green-600' : 'text-red-600'
                              }`}>
                                {transaction.transactionType === 'income' ? '+' : '-'}{fmtCurr(transaction.net_amount, transaction.currency)}
                              </td>
                              <td className="py-3 px-4 text-right text-sm text-gray-600">
                                {transaction.tax_amount > 0 ? fmtCurr(transaction.tax_amount, transaction.currency) : '-'}
                              </td>
                              <td className="py-3 px-4 text-right text-sm font-semibold text-gray-900">
                                {fmtCurr(transaction.gross_amount, transaction.currency)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {txTotalPages > 1 && (
                    <div className="flex items-center justify-between pt-2">
                      <span className="text-sm text-gray-500">
                        Page {txPage} of {txTotalPages} &mdash; showing {((txPage - 1) * TX_PER_PAGE) + 1}–{Math.min(txPage * TX_PER_PAGE, filteredTransactions.length)} of {filteredTransactions.length}
                      </span>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setTxPage(1)}
                          disabled={txPage === 1}
                          className="px-2 py-1 text-sm border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
                        >«</button>
                        <button
                          onClick={() => setTxPage(p => Math.max(1, p - 1))}
                          disabled={txPage === 1}
                          className="px-3 py-1 text-sm border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
                        >Prev</button>
                        <button
                          onClick={() => setTxPage(p => Math.min(txTotalPages, p + 1))}
                          disabled={txPage === txTotalPages}
                          className="px-3 py-1 text-sm border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
                        >Next</button>
                        <button
                          onClick={() => setTxPage(txTotalPages)}
                          disabled={txPage === txTotalPages}
                          className="px-2 py-1 text-sm border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
                        >»</button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Reports View */}
              {activeView === 'reports' && summary && health && (
                <div className="space-y-6">
                  {/* Report Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-full ${
                          isIrishEntity ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {isIrishEntity ? 'Irish Financial Law (Companies Act 2014 & FRS 102)' : 'Indian Financial Law (Companies Act 2013 & Ind AS)'}
                        </span>
                        <span className="text-xs text-gray-500 font-medium">
                          Currency: {activeCurrency} ({isIrishEntity ? 'EUR / €' : 'INR / ₹'})
                        </span>
                      </div>
                      <h2 className="text-xl font-semibold text-gray-900">
                        {isIrishEntity ? 'Profit & Loss Account' : 'Statement of Profit and Loss'}
                      </h2>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleGenerateFinanceReportPDF('preview')}
                        disabled={pdfGenerating || !companySettings}
                        className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <Eye className="w-5 h-5 text-gray-600" />
                        {pdfGenerating ? 'Generating...' : 'Preview PDF'}
                      </button>
                      <button
                        onClick={() => handleGenerateFinanceReportPDF('download')}
                        disabled={pdfGenerating || !companySettings}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                      >
                        <Download className="w-5 h-5" />
                        {pdfGenerating ? 'Generating...' : 'Download PDF'}
                      </button>
                    </div>
                  </div>

                  {!companySettings && (
                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 flex items-start gap-3">
                      <AlertTriangle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-yellow-800">Company Settings Required</p>
                        <p className="text-sm text-yellow-700">Please configure your company settings in Invoice Management to enable PDF generation with company branding.</p>
                      </div>
                    </div>
                  )}

                  {/* Profit & Loss Statement Card */}
                  <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm" ref={reportRef}>
                    {/* Header info */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-gray-200 mb-6 gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-gray-900">
                          {isIrishEntity ? 'Profit and Loss Account' : 'Statement of Profit and Loss'} — {getPeriodLabel()}
                        </h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Period: {formatDate(getDateRange().startDate, isIrishEntity)} to {formatDate(getDateRange().endDate, isIrishEntity)} | Standard: {isIrishEntity ? 'Companies Act 2014 & FRS 102' : 'Schedule III, Companies Act 2013 & Ind AS'}
                        </p>
                      </div>
                      <div className="text-left sm:text-right text-xs text-gray-600 space-y-0.5">
                        <p className="font-semibold text-gray-900">{companySettings?.company_name}</p>
                        {isIrishEntity ? (
                          <>
                            <p>CRO Number: <span className="font-medium text-gray-800">{companySettings?.cro_number || 'N/A'}</span></p>
                            <p>VAT Number: <span className="font-medium text-gray-800">{companySettings?.vat_number || 'N/A'}</span></p>
                          </>
                        ) : (
                          <>
                            <p>CIN: <span className="font-medium text-gray-800">{companySettings?.cin || 'N/A'}</span></p>
                            <p>GSTIN: <span className="font-medium text-gray-800">{companySettings?.gstin || 'N/A'}</span></p>
                            {companySettings?.pan && <p>PAN: <span className="font-medium text-gray-800">{companySettings.pan}</span></p>}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-5">
                      {/* Income Section */}
                      <div>
                        <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-gray-100">
                          <h4 className="text-xs font-bold tracking-wider text-gray-700 uppercase">
                            {isIrishEntity ? '1. TURNOVER & OPERATING INCOME' : 'I. REVENUE FROM OPERATIONS & OTHER INCOME'}
                          </h4>
                          <span className="text-xs text-gray-400 font-medium">Net Amount</span>
                        </div>
                        <div className="space-y-2 pl-2">
                          {summary.income.breakdown.length > 0 ? (
                            summary.income.breakdown.map(({ label, amount }) => (
                              <div key={label} className="flex justify-between text-sm py-0.5 hover:bg-gray-50 rounded px-2">
                                <span className="text-gray-700">{label}</span>
                                <span className="font-medium text-gray-900">{fmtCurr(amount)}</span>
                              </div>
                            ))
                          ) : (
                            <div className="flex justify-between text-sm text-gray-400 py-0.5 px-2">
                              <span>No turnover recorded</span>
                              <span>{fmtCurr(0)}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex justify-between font-semibold text-green-700 mt-2 pt-2 border-t border-gray-200 px-2 bg-green-50/50 rounded">
                          <span>{isIrishEntity ? 'Total Turnover & Operating Income (Net)' : 'Total Revenue (I) — Net of Tax'}</span>
                          <span>{fmtCurr(summary.income.total)}</span>
                        </div>
                        {summary.income.tax !== undefined && summary.income.tax > 0 && (
                          <div className="flex justify-between text-xs text-amber-700 pt-1.5 px-2">
                            <span>Statutory Tax Collected ({isIrishEntity ? 'VAT Output Tax' : 'GST Output Liability'})</span>
                            <span className="font-medium">{fmtCurr(summary.income.tax)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-xs text-gray-500 pt-1 px-2">
                          <span>Gross Operating Inflow (Cash Received)</span>
                          <span className="font-medium">{fmtCurr(summary.income.gross || summary.income.total)}</span>
                        </div>
                      </div>

                      {/* Capital Section */}
                      {summary.capital.total > 0 && (
                        <div>
                          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-gray-100">
                            <h4 className="text-xs font-bold tracking-wider text-gray-700 uppercase">
                              {isIrishEntity ? '2. CAPITAL INJECTIONS & EQUITY RESERVE' : 'CAPITAL RECEIPTS & EQUITY CONTRIBUTION'}
                            </h4>
                            <span className="text-xs text-gray-400 font-medium">Equity Addition</span>
                          </div>
                          <div className="space-y-2 pl-2">
                            {summary.capital.breakdown.map(({ label, amount }) => (
                              <div key={label} className="flex justify-between text-sm py-0.5 hover:bg-gray-50 rounded px-2">
                                <span className="text-gray-700">{label}</span>
                                <span className="font-medium text-gray-900">{fmtCurr(amount)}</span>
                              </div>
                            ))}
                          </div>
                          <div className="flex justify-between font-semibold text-blue-700 mt-2 pt-2 border-t border-gray-200 px-2 bg-blue-50/50 rounded">
                            <span>{isIrishEntity ? 'Total Capital Injections' : 'Total Capital Receipts'}</span>
                            <span>{fmtCurr(summary.capital.total)}</span>
                          </div>
                        </div>
                      )}

                      {/* Expenses Section */}
                      <div>
                        <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-gray-100">
                          <h4 className="text-xs font-bold tracking-wider text-gray-700 uppercase">
                            {isIrishEntity ? '3. EXPENDITURE & OPERATING CHARGES' : 'II. EXPENSES & OPERATIONAL OUTFLOWS'}
                          </h4>
                          <span className="text-xs text-gray-400 font-medium">Expenditure</span>
                        </div>
                        <div className="space-y-2 pl-2">
                          {summary.expenses.breakdown.length > 0 ? (
                            summary.expenses.breakdown.map(({ label, amount }) => (
                              <div key={label} className="flex justify-between text-sm py-0.5 hover:bg-gray-50 rounded px-2">
                                <span className="text-gray-700">{label}</span>
                                <span className="font-medium text-gray-900">{fmtCurr(amount)}</span>
                              </div>
                            ))
                          ) : (
                            <div className="flex justify-between text-sm text-gray-400 py-0.5 px-2">
                              <span>No expenses recorded</span>
                              <span>{fmtCurr(0)}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex justify-between font-semibold text-red-700 mt-2 pt-2 border-t border-gray-200 px-2 bg-red-50/50 rounded">
                          <span>{isIrishEntity ? 'Total Operating Charges' : 'Total Expenses (II)'}</span>
                          <span>{fmtCurr(summary.expenses.total)}</span>
                        </div>
                      </div>

                      {/* Net Profit */}
                      <div className="flex justify-between items-center text-lg font-bold pt-4 pb-1 border-t-2 border-b-2 border-gray-900 px-2">
                        <span>{isIrishEntity ? 'Profit / (Loss) on Ordinary Activities Before Taxation' : 'III. Profit / (Loss) Before Tax (I - II)'}</span>
                        <span className={summary.netProfit >= 0 ? 'text-green-600' : 'text-red-600'}>
                          {fmtCurr(summary.netProfit)}
                        </span>
                      </div>

                      {/* Statutory Declaration Disclaimer Footnote */}
                      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs text-gray-600 flex items-start gap-2.5 mt-4">
                        <ShieldCheck className="w-4 h-4 text-gray-500 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="font-semibold text-gray-800">
                            {isIrishEntity ? 'Irish Statutory Compliance (Companies Act 2014 & FRS 102)' : 'Indian Statutory Compliance (Schedule III, Companies Act, 2013)'}
                          </p>
                          <p className="mt-0.5 text-gray-500">
                            {isIrishEntity
                              ? `Management accounts prepared in accordance with the Companies Act 2014. CRO Registration No: ${companySettings?.cro_number || 'N/A'}, VAT No: ${companySettings?.vat_number || 'N/A'}. This is a computer-generated statutory record.`
                              : `Statement of Profit & Loss prepared in accordance with Schedule III of the Companies Act, 2013 and applicable Ind AS. CIN: ${companySettings?.cin || 'N/A'}, GSTIN: ${companySettings?.gstin || 'N/A'}. This is a computer-generated statutory record.`}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Key Metrics */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                      <h4 className="text-sm font-medium text-gray-600 mb-2">Gross Profit Margin</h4>
                      <p className="text-2xl font-bold text-gray-900">
                        {summary.profitMargin.toFixed(1)}%
                      </p>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                      <h4 className="text-sm font-medium text-gray-600 mb-2">
                        {isIrishEntity ? 'Operating Cost Ratio' : 'Operating Expenses Ratio'}
                      </h4>
                      <p className="text-2xl font-bold text-gray-900">
                        {summary.income.total > 0 
                          ? ((summary.expenses.total / summary.income.total) * 100).toFixed(1)
                          : 0}%
                      </p>
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                      <h4 className="text-sm font-medium text-gray-600 mb-2">
                        {isIrishEntity ? 'YTD Retained Profit' : 'YTD Profit'}
                      </h4>
                      <p className={`text-2xl font-bold ${health.yearToDateProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {fmtCurr(health.yearToDateProfit)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== STATUTORY GST REPORTING VIEW (INDIAN LAW / GSTR-3B) ==================== */}
              {activeView === 'gst' && gstData && (
                <div className="space-y-6">
                  {/* Header & Action Bar */}
                  <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-xl p-6 text-white shadow-md">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-amber-400 text-amber-950 uppercase tracking-wide">
                            Statutory Return
                          </span>
                          <span className="text-xs text-blue-200 font-medium">
                            Central Goods & Services Tax Act, 2017 &bull; Rule 61(5)
                          </span>
                        </div>
                        <h2 className="text-2xl font-bold mt-1 tracking-tight">
                          FORM GSTR-3B &mdash; Summary Tax Return
                        </h2>
                        <p className="text-xs text-blue-200/90 mt-1 max-w-2xl">
                          Monthly / Quarterly statutory summary return for outward supplies (GST intake), inward input tax credit (GST outgoing), and net tax settlement payable in cash vs credit carried forward.
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-xs text-blue-100">
                          <div>
                            <span className="opacity-70">GSTIN:</span>{' '}
                            <span className="font-semibold text-white">{companySettings?.gstin || gstData.companySettings.gstin || '06AAACK9999K1Z5'}</span>
                          </div>
                          <div>
                            <span className="opacity-70">Jurisdiction / State:</span>{' '}
                            <span className="font-semibold text-white">{companySettings?.state || gstData.companySettings.state || 'Haryana'}</span>
                          </div>
                          <div>
                            <span className="opacity-70">Tax Period:</span>{' '}
                            <span className="font-semibold text-white">{getPeriodLabel()} ({gstData.financialYear})</span>
                          </div>
                          <div>
                            <span className="opacity-70">Statutory Due Date:</span>{' '}
                            <span className="font-semibold text-amber-300">{gstData.statutoryDueDate}</span>
                          </div>
                        </div>
                      </div>

                      {/* PDF Action Buttons */}
                      <div className="flex items-center gap-2.5 self-stretch md:self-auto justify-end">
                        <button
                          onClick={() => handleGenerateTaxPDF('preview')}
                          disabled={taxPdfGenerating}
                          className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-sm font-medium border border-white/20 transition-colors disabled:opacity-50"
                        >
                          <Eye className="w-4 h-4" />
                          Preview GSTR-3B PDF
                        </button>
                        <button
                          onClick={() => handleGenerateTaxPDF('download')}
                          disabled={taxPdfGenerating}
                          className="flex items-center gap-2 px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-medium shadow transition-colors disabled:opacity-50"
                        >
                          <Download className="w-4 h-4" />
                          {taxPdfGenerating ? 'Generating...' : 'Download GSTR-3B PDF'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 3 Core Statutory KPI Cards: Intake, Outgoing, Overall Due */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* 1. GST Intake (Output Tax Liability) */}
                    <div className="bg-white border border-blue-200 rounded-xl p-5 shadow-sm relative overflow-hidden">
                      <div className="flex items-center justify-between pb-2 border-b border-blue-100">
                        <span className="text-xs font-bold text-blue-700 tracking-wider uppercase">
                          1. GST INTAKE (OUTPUT TAX)
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800">
                          Table 3.1 Total
                        </span>
                      </div>
                      <div className="mt-3">
                        <p className="text-xs text-gray-500">Total Output Tax Liability</p>
                        <p className="text-2xl font-bold text-gray-900 mt-0.5">
                          {fmtCurr(gstData.intake.totalOutputTax, 'INR')}
                        </p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5 text-xs text-gray-600">
                        <div className="flex justify-between">
                          <span>Taxable Supplies Value:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.intake.totalTaxableValue, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Integrated Tax (IGST):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.intake.igst, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Central Tax (CGST):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.intake.cgst, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>State / UT Tax (SGST):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.intake.sgst, 'INR')}</span>
                        </div>
                      </div>
                    </div>

                    {/* 2. GST Outgoing (Eligible Input Tax Credit / ITC) */}
                    <div className="bg-white border border-green-200 rounded-xl p-5 shadow-sm relative overflow-hidden">
                      <div className="flex items-center justify-between pb-2 border-b border-green-100">
                        <span className="text-xs font-bold text-green-700 tracking-wider uppercase">
                          2. GST OUTGOING (ELIGIBLE ITC)
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-green-100 text-green-800">
                          Table 4(C) Net
                        </span>
                      </div>
                      <div className="mt-3">
                        <p className="text-xs text-gray-500">Net Eligible Input Tax Credit</p>
                        <p className="text-2xl font-bold text-gray-900 mt-0.5">
                          {fmtCurr(gstData.outgoing.totalEligibleITC, 'INR')}
                        </p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5 text-xs text-gray-600">
                        <div className="flex justify-between">
                          <span>Eligible Inward Purchases:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.outgoing.totalTaxableValue, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Integrated Tax (IGST):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.outgoing.igst, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Central Tax (CGST):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.outgoing.cgst, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>State / UT Tax (SGST):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.outgoing.sgst, 'INR')}</span>
                        </div>
                      </div>
                    </div>

                    {/* 3. Overall Due (Tax Payable in Cash vs Credit Carried Forward) */}
                    <div className={`border rounded-xl p-5 shadow-sm relative overflow-hidden ${
                      gstData.overallDue.status === 'payable'
                        ? 'bg-red-50/50 border-red-200'
                        : 'bg-emerald-50/50 border-emerald-200'
                    }`}>
                      <div className="flex items-center justify-between pb-2 border-b border-gray-200">
                        <span className={`text-xs font-bold tracking-wider uppercase ${
                          gstData.overallDue.status === 'payable' ? 'text-red-700' : 'text-emerald-700'
                        }`}>
                          3. OVERALL DUE (SETTLEMENT)
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          gstData.overallDue.status === 'payable'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          Table 6.1 Net
                        </span>
                      </div>
                      <div className="mt-3">
                        <p className="text-xs text-gray-600">
                          {gstData.overallDue.status === 'payable'
                            ? 'Net GST Payable in Cash (Cash Ledger)'
                            : 'Net ITC Balance Carried Forward (Credit Ledger)'}
                        </p>
                        <p className={`text-2xl font-bold mt-0.5 ${
                          gstData.overallDue.status === 'payable' ? 'text-red-700' : 'text-emerald-700'
                        }`}>
                          {fmtCurr(
                            gstData.overallDue.status === 'payable'
                              ? gstData.overallDue.totalNetPayable
                              : gstData.overallDue.totalCreditCarriedForward,
                            'INR'
                          )}
                        </p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-gray-200 space-y-1.5 text-xs text-gray-600">
                        <div className="flex justify-between">
                          <span>Paid through ITC Offset:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.overallDue.total.paid_via_itc, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>IGST Cash Due:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(gstData.overallDue.igst.tax_paid_in_cash, 'INR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>CGST + SGST Cash Due:</span>
                          <span className="font-medium text-gray-900">
                            {fmtCurr(gstData.overallDue.cgst.tax_paid_in_cash + gstData.overallDue.sgst.tax_paid_in_cash, 'INR')}
                          </span>
                        </div>
                        <div className="flex justify-between font-medium">
                          <span>Filing Due Date:</span>
                          <span className="text-red-700">{gstData.statutoryDueDate}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Sub-Tabs for Statutory Tables vs Registers */}
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200">
                    <div className="border-b border-gray-200 px-4 pt-3 flex gap-2">
                      <button
                        onClick={() => setTaxTabRegister('summary')}
                        className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                          taxTabRegister === 'summary'
                            ? 'border-blue-600 text-blue-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        GSTR-3B Statutory Tables (3.1, 4, 6.1)
                      </button>
                      <button
                        onClick={() => setTaxTabRegister('intake')}
                        className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
                          taxTabRegister === 'intake'
                            ? 'border-blue-600 text-blue-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        Outward Supplies Register (Tax Invoices)
                        <span className="px-1.5 py-0.2 rounded-full text-xs bg-blue-100 text-blue-800 font-semibold">
                          {gstData.intake.items.length}
                        </span>
                      </button>
                      <button
                        onClick={() => setTaxTabRegister('outgoing')}
                        className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
                          taxTabRegister === 'outgoing'
                            ? 'border-blue-600 text-blue-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        Inward Supplies Register (Purchase Vouchers / ITC)
                        <span className="px-1.5 py-0.2 rounded-full text-xs bg-green-100 text-green-800 font-semibold">
                          {gstData.outgoing.items.length}
                        </span>
                      </button>
                    </div>

                    <div className="p-5">
                      {/* Sub-View: Statutory Tables */}
                      {taxTabRegister === 'summary' && (
                        <div className="space-y-6">
                          {/* Table 3.1 Outward Supplies */}
                          <div>
                            <div className="flex items-center justify-between pb-2 mb-3 border-b border-gray-200">
                              <div>
                                <h4 className="text-sm font-bold text-gray-900">
                                  3.1 Details of Outward Supplies and Inward Supplies Liable to Reverse Charge
                                </h4>
                                <p className="text-xs text-gray-500">
                                  As required under Table 3.1 of Form GSTR-3B
                                </p>
                              </div>
                              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                Output Tax Intake
                              </span>
                            </div>
                            <div className="overflow-x-auto border border-gray-200 rounded-lg">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                  <tr>
                                    <th className="py-2.5 px-3">Nature of Supplies</th>
                                    <th className="py-2.5 px-3 text-right">Total Taxable Value</th>
                                    <th className="py-2.5 px-3 text-right">Integrated Tax (IGST)</th>
                                    <th className="py-2.5 px-3 text-right">Central Tax (CGST)</th>
                                    <th className="py-2.5 px-3 text-right">State / UT Tax (SGST)</th>
                                    <th className="py-2.5 px-3 text-right">Total Tax Liability</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">
                                      (a) Outward taxable supplies (other than zero rated, nil rated and exempted)
                                    </td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.outwardTaxable.taxable_value, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.outwardTaxable.igst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.outwardTaxable.cgst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.outwardTaxable.sgst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(gstData.intake.table31.outwardTaxable.total_tax, 'INR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">
                                      (b) Outward taxable supplies (zero rated - exports / SEZ)
                                    </td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.zeroRated.taxable_value, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.zeroRated.igst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.zeroRated.cgst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.zeroRated.sgst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(gstData.intake.table31.zeroRated.total_tax, 'INR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">
                                      (c) Other outward supplies (nil rated, exempted)
                                    </td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.nilRatedExempt.taxable_value, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(0, 'INR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">
                                      (d) Inward supplies liable to reverse charge
                                    </td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.intake.table31.inwardReverseCharge.taxable_value, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(0, 'INR')}</td>
                                  </tr>
                                  <tr className="bg-blue-50/70 font-bold text-blue-900 border-t-2 border-blue-200">
                                    <td className="py-3 px-3">Total Table 3.1 Outward Liability (GST Intake)</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.intake.totalTaxableValue, 'INR')}</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.intake.igst, 'INR')}</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.intake.cgst, 'INR')}</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.intake.sgst, 'INR')}</td>
                                    <td className="py-3 px-3 text-right text-blue-700 text-sm">{fmtCurr(gstData.intake.totalOutputTax, 'INR')}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Table 4 Eligible ITC */}
                          <div>
                            <div className="flex items-center justify-between pb-2 mb-3 border-b border-gray-200">
                              <div>
                                <h4 className="text-sm font-bold text-gray-900">
                                  4. Eligible Input Tax Credit (ITC)
                                </h4>
                                <p className="text-xs text-gray-500">
                                  Section 16 & Section 17 of CGST Act, 2017 & Table 4 of Form GSTR-3B
                                </p>
                              </div>
                              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-green-50 text-green-700 border border-green-200">
                                Input Tax Credit Outgoing
                              </span>
                            </div>
                            <div className="overflow-x-auto border border-gray-200 rounded-lg">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                  <tr>
                                    <th className="py-2.5 px-3">Details of Input Tax Credit</th>
                                    <th className="py-2.5 px-3 text-right">Taxable Inward Spend</th>
                                    <th className="py-2.5 px-3 text-right">Integrated Tax (IGST)</th>
                                    <th className="py-2.5 px-3 text-right">Central Tax (CGST)</th>
                                    <th className="py-2.5 px-3 text-right">State / UT Tax (SGST)</th>
                                    <th className="py-2.5 px-3 text-right">Total Eligible ITC</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">
                                      (A)(5) All other ITC (Inward business supplies & vendor purchases)
                                    </td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.outgoing.table4.allOtherITC.taxable_value, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.outgoing.table4.allOtherITC.igst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.outgoing.table4.allOtherITC.cgst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.outgoing.table4.allOtherITC.sgst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(gstData.outgoing.table4.allOtherITC.total_itc, 'INR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">
                                      (A)(2) Import of services
                                    </td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.outgoing.table4.importServices.taxable_value, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.outgoing.table4.importServices.igst, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(gstData.outgoing.table4.importServices.total_itc, 'INR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">
                                      (B) ITC Reversed (As per Rules 42 & 43)
                                    </td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(0, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(0, 'INR')}</td>
                                  </tr>
                                  <tr className="bg-green-50/70 font-bold text-green-900 border-t-2 border-green-200">
                                    <td className="py-3 px-3">(C) Net Eligible ITC Available (GST Outgoing)</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.outgoing.totalTaxableValue, 'INR')}</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.outgoing.igst, 'INR')}</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.outgoing.cgst, 'INR')}</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.outgoing.sgst, 'INR')}</td>
                                    <td className="py-3 px-3 text-right text-green-700 text-sm">{fmtCurr(gstData.outgoing.totalEligibleITC, 'INR')}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Table 6.1 Payment of Tax */}
                          <div>
                            <div className="flex items-center justify-between pb-2 mb-3 border-b border-gray-200">
                              <div>
                                <h4 className="text-sm font-bold text-gray-900">
                                  6.1 Payment of Tax (Net Tax Payable in Cash vs Credit Carried Forward)
                                </h4>
                                <p className="text-xs text-gray-500">
                                  Statutory tax offset and final cash outflow determination
                                </p>
                              </div>
                              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Overall Due Settlement
                              </span>
                            </div>
                            <div className="overflow-x-auto border border-gray-200 rounded-lg">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                  <tr>
                                    <th className="py-2.5 px-3">Tax Head Description</th>
                                    <th className="py-2.5 px-3 text-right">Output Tax Payable</th>
                                    <th className="py-2.5 px-3 text-right">Paid through ITC Offset</th>
                                    <th className="py-2.5 px-3 text-right">Tax Paid in Cash</th>
                                    <th className="py-2.5 px-3 text-right">ITC Balance Carried Forward</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">Integrated Tax (IGST)</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.overallDue.igst.tax_payable, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right text-green-600">{fmtCurr(gstData.overallDue.igst.paid_via_itc, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-medium text-red-600">{fmtCurr(gstData.overallDue.igst.tax_paid_in_cash, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-medium text-blue-600">{fmtCurr(gstData.overallDue.igst.balance_credit_carried_forward, 'INR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">Central Tax (CGST)</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.overallDue.cgst.tax_payable, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right text-green-600">{fmtCurr(gstData.overallDue.cgst.paid_via_itc, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-medium text-red-600">{fmtCurr(gstData.overallDue.cgst.tax_paid_in_cash, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-medium text-blue-600">{fmtCurr(gstData.overallDue.cgst.balance_credit_carried_forward, 'INR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">State / UT Tax (SGST)</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(gstData.overallDue.sgst.tax_payable, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right text-green-600">{fmtCurr(gstData.overallDue.sgst.paid_via_itc, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-medium text-red-600">{fmtCurr(gstData.overallDue.sgst.tax_paid_in_cash, 'INR')}</td>
                                    <td className="py-2.5 px-3 text-right font-medium text-blue-600">{fmtCurr(gstData.overallDue.sgst.balance_credit_carried_forward, 'INR')}</td>
                                  </tr>
                                  <tr className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-300">
                                    <td className="py-3 px-3">Total Net Settlement</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(gstData.overallDue.total.tax_payable, 'INR')}</td>
                                    <td className="py-3 px-3 text-right text-green-700">{fmtCurr(gstData.overallDue.total.paid_via_itc, 'INR')}</td>
                                    <td className="py-3 px-3 text-right text-red-700 text-sm">
                                      {fmtCurr(gstData.overallDue.totalNetPayable, 'INR')}
                                    </td>
                                    <td className="py-3 px-3 text-right text-blue-700 text-sm">
                                      {fmtCurr(gstData.overallDue.totalCreditCarriedForward, 'INR')}
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Sub-View: Outward Supplies Register (Tax Invoices) */}
                      {taxTabRegister === 'intake' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-bold text-gray-800">
                              Outward Taxable Supplies Register ({gstData.intake.items.length} Invoices)
                            </h4>
                            <span className="text-xs text-gray-500">Reconciled with Table 3.1</span>
                          </div>
                          <div className="overflow-x-auto border border-gray-200 rounded-lg">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                <tr>
                                  <th className="py-2 px-3">Date</th>
                                  <th className="py-2 px-3">Invoice No.</th>
                                  <th className="py-2 px-3">Recipient Customer</th>
                                  <th className="py-2 px-3">GSTIN</th>
                                  <th className="py-2 px-3">Type</th>
                                  <th className="py-2 px-3 text-right">Taxable Value</th>
                                  <th className="py-2 px-3 text-right">IGST</th>
                                  <th className="py-2 px-3 text-right">CGST</th>
                                  <th className="py-2 px-3 text-right">SGST</th>
                                  <th className="py-2 px-3 text-right">Total Tax</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {gstData.intake.items.length === 0 ? (
                                  <tr>
                                    <td colSpan={10} className="py-8 text-center text-gray-400">
                                      No outward taxable supplies recorded in this period.
                                    </td>
                                  </tr>
                                ) : (
                                  gstData.intake.items.map((item) => (
                                    <tr key={item.id} className="hover:bg-gray-50/80">
                                      <td className="py-2 px-3 whitespace-nowrap">{formatDate(item.date)}</td>
                                      <td className="py-2 px-3 font-medium text-gray-900">{item.reference_number}</td>
                                      <td className="py-2 px-3 font-medium text-gray-800">{item.party_name}</td>
                                      <td className="py-2 px-3 text-gray-500">{item.party_gstin || 'Unregistered'}</td>
                                      <td className="py-2 px-3">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                          item.supply_type === 'intra-state'
                                            ? 'bg-blue-100 text-blue-700'
                                            : item.supply_type === 'inter-state'
                                            ? 'bg-purple-100 text-purple-700'
                                            : 'bg-amber-100 text-amber-700'
                                        }`}>
                                          {item.supply_type === 'intra-state' ? 'Intra' : item.supply_type === 'inter-state' ? 'Inter' : 'Export'}
                                        </span>
                                      </td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.taxable_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.igst_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.cgst_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.sgst_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right font-semibold text-gray-900">{fmtCurr(item.total_tax, 'INR')}</td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Sub-View: Inward Supplies Register (Purchase Vouchers) */}
                      {taxTabRegister === 'outgoing' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-bold text-gray-800">
                              Inward Supplies / Eligible Purchase Vouchers ({gstData.outgoing.items.length} Vouchers)
                            </h4>
                            <span className="text-xs text-gray-500">Reconciled with Table 4</span>
                          </div>
                          <div className="overflow-x-auto border border-gray-200 rounded-lg">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                <tr>
                                  <th className="py-2 px-3">Date</th>
                                  <th className="py-2 px-3">Voucher No.</th>
                                  <th className="py-2 px-3">Vendor / Supplier</th>
                                  <th className="py-2 px-3">Category</th>
                                  <th className="py-2 px-3">Type</th>
                                  <th className="py-2 px-3 text-right">Taxable Spend</th>
                                  <th className="py-2 px-3 text-right">IGST</th>
                                  <th className="py-2 px-3 text-right">CGST</th>
                                  <th className="py-2 px-3 text-right">SGST</th>
                                  <th className="py-2 px-3 text-right">Eligible ITC</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {gstData.outgoing.items.length === 0 ? (
                                  <tr>
                                    <td colSpan={10} className="py-8 text-center text-gray-400">
                                      No inward purchase vouchers recorded in this period.
                                    </td>
                                  </tr>
                                ) : (
                                  gstData.outgoing.items.map((item) => (
                                    <tr key={item.id} className="hover:bg-gray-50/80">
                                      <td className="py-2 px-3 whitespace-nowrap">{formatDate(item.date)}</td>
                                      <td className="py-2 px-3 font-medium text-gray-900">{item.reference_number}</td>
                                      <td className="py-2 px-3 font-medium text-gray-800">{item.party_name}</td>
                                      <td className="py-2 px-3 text-gray-500">{item.category || 'General Expense'}</td>
                                      <td className="py-2 px-3">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                          item.supply_type === 'intra-state'
                                            ? 'bg-green-100 text-green-700'
                                            : 'bg-purple-100 text-purple-700'
                                        }`}>
                                          {item.supply_type === 'intra-state' ? 'Intra' : 'Inter'}
                                        </span>
                                      </td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.taxable_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.igst_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.cgst_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.sgst_amount, 'INR')}</td>
                                      <td className="py-2 px-3 text-right font-semibold text-green-700">{fmtCurr(item.total_tax, 'INR')}</td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Statutory Legal Footer */}
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-3.5 text-xs text-gray-600 flex items-start gap-3">
                    <ShieldCheck className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="font-semibold text-gray-900">
                        Indian Statutory Compliance &mdash; Central Goods and Services Tax Act, 2017
                      </p>
                      <p className="mt-0.5 text-gray-500">
                        Form GSTR-3B summary return generated pursuant to Rule 61(5) of the Central Goods and Services Tax Rules, 2017. Registered GSTIN: {companySettings?.gstin || gstData.companySettings.gstin || '06AAACK9999K1Z5'}. Retain all tax invoices, credit notes, and input tax vouchers for a minimum period of 72 months pursuant to Section 36 of the CGST Act.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== STATUTORY VAT REPORTING VIEW (IRISH LAW / REVENUE VAT 3) ==================== */}
              {activeView === 'vat' && vatData && (
                <div className="space-y-6">
                  {/* Header & Action Bar */}
                  <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 rounded-xl p-6 text-white shadow-md">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-amber-400 text-amber-950 uppercase tracking-wide">
                            Statutory Return
                          </span>
                          <span className="text-xs text-emerald-200 font-medium">
                            Revenue Commissioners Ireland &bull; Value-Added Tax Consolidation Act 2010
                          </span>
                        </div>
                        <h2 className="text-2xl font-bold mt-1 tracking-tight">
                          FORM VAT 3 &mdash; Value-Added Tax Return
                        </h2>
                        <p className="text-xs text-emerald-200/90 mt-1 max-w-2xl">
                          Statutory VAT 3 return detailing Box T1 (VAT on sales / turnover intake), Box T2 (VAT on purchases / deductible outgoing), and overall due Box T3 (Net VAT Payable) or Box T4 (Net VAT Repayable).
                        </p>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-xs text-emerald-100">
                          <div>
                            <span className="opacity-70">VAT Reg No:</span>{' '}
                            <span className="font-semibold text-white">{companySettings?.vat_number || vatData.companySettings.vat_number || 'IE3948210AH'}</span>
                          </div>
                          <div>
                            <span className="opacity-70">CRO Company No:</span>{' '}
                            <span className="font-semibold text-white">{companySettings?.cro_number || vatData.companySettings.cro_number || '748192'}</span>
                          </div>
                          <div>
                            <span className="opacity-70">Tax Period:</span>{' '}
                            <span className="font-semibold text-white">{getPeriodLabel()} (Tax Year {vatData.calendarYear})</span>
                          </div>
                          <div>
                            <span className="opacity-70">ROS Filing Due:</span>{' '}
                            <span className="font-semibold text-amber-300">{vatData.rosDueDate}</span>
                          </div>
                        </div>
                      </div>

                      {/* PDF Action Buttons */}
                      <div className="flex items-center gap-2.5 self-stretch md:self-auto justify-end">
                        <button
                          onClick={() => handleGenerateTaxPDF('preview')}
                          disabled={taxPdfGenerating}
                          className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-sm font-medium border border-white/20 transition-colors disabled:opacity-50"
                        >
                          <Eye className="w-4 h-4" />
                          Preview VAT 3 PDF
                        </button>
                        <button
                          onClick={() => handleGenerateTaxPDF('download')}
                          disabled={taxPdfGenerating}
                          className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-sm font-medium shadow transition-colors disabled:opacity-50"
                        >
                          <Download className="w-4 h-4" />
                          {taxPdfGenerating ? 'Generating...' : 'Download VAT 3 PDF'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 3 Core Statutory KPI Cards: Intake (Box T1), Outgoing (Box T2), Overall Due (Box T3/T4) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* 1. VAT Intake (Box T1 - VAT on Sales) */}
                    <div className="bg-white border border-blue-200 rounded-xl p-5 shadow-sm relative overflow-hidden">
                      <div className="flex items-center justify-between pb-2 border-b border-blue-100">
                        <span className="text-xs font-bold text-blue-700 tracking-wider uppercase">
                          1. VAT INTAKE (BOX T1 - SALES)
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800">
                          Box T1 Official
                        </span>
                      </div>
                      <div className="mt-3">
                        <p className="text-xs text-gray-500">VAT Charged on Sales / Turnover</p>
                        <p className="text-2xl font-bold text-gray-900 mt-0.5">
                          {fmtCurr(vatData.intake.boxT1, 'EUR')}
                        </p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5 text-xs text-gray-600">
                        <div className="flex justify-between">
                          <span>Gross Turnover (incl. VAT):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(vatData.intake.grossTurnover, 'EUR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Net Turnover (excl. VAT):</span>
                          <span className="font-medium text-gray-900">{fmtCurr(vatData.intake.netTurnover, 'EUR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Standard 23% VAT:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(vatData.intake.rateSchedule.standard23.vatAmount, 'EUR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Reduced 13.5% VAT:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(vatData.intake.rateSchedule.reduced135.vatAmount, 'EUR')}</span>
                        </div>
                      </div>
                    </div>

                    {/* 2. VAT Outgoing (Box T2 - VAT on Purchases) */}
                    <div className="bg-white border border-green-200 rounded-xl p-5 shadow-sm relative overflow-hidden">
                      <div className="flex items-center justify-between pb-2 border-b border-green-100">
                        <span className="text-xs font-bold text-green-700 tracking-wider uppercase">
                          2. VAT OUTGOING (BOX T2 - PURCHASES)
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-green-100 text-green-800">
                          Box T2 Official
                        </span>
                      </div>
                      <div className="mt-3">
                        <p className="text-xs text-gray-500">Allowable Deductible Input VAT (s.59)</p>
                        <p className="text-2xl font-bold text-gray-900 mt-0.5">
                          {fmtCurr(vatData.outgoing.boxT2, 'EUR')}
                        </p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5 text-xs text-gray-600">
                        <div className="flex justify-between">
                          <span>Gross Inward Purchases:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(vatData.outgoing.grossPurchases, 'EUR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Net Deductible Purchases:</span>
                          <span className="font-medium text-gray-900">{fmtCurr(vatData.outgoing.netPurchases, 'EUR')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Expense Categories Count:</span>
                          <span className="font-medium text-gray-900">{vatData.outgoing.breakdownByCategory.length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Statutory Basis:</span>
                          <span className="font-medium text-gray-900">s.59 VATCA 2010</span>
                        </div>
                      </div>
                    </div>

                    {/* 3. Overall Due: Box T3 Net VAT Payable / Box T4 Net VAT Repayable */}
                    <div className={`border rounded-xl p-5 shadow-sm relative overflow-hidden ${
                      vatData.overallDue.status === 'payable'
                        ? 'bg-red-50/50 border-red-200'
                        : 'bg-emerald-50/50 border-emerald-200'
                    }`}>
                      <div className="flex items-center justify-between pb-2 border-b border-gray-200">
                        <span className={`text-xs font-bold tracking-wider uppercase ${
                          vatData.overallDue.status === 'payable' ? 'text-red-700' : 'text-emerald-700'
                        }`}>
                          3. OVERALL DUE (BOX T3 / T4)
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          vatData.overallDue.status === 'payable'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {vatData.overallDue.status === 'payable' ? 'Box T3 Payable' : 'Box T4 Repayable'}
                        </span>
                      </div>
                      <div className="mt-3">
                        <p className="text-xs text-gray-600">
                          {vatData.overallDue.status === 'payable'
                            ? 'Box T3: Net VAT Payable to Revenue'
                            : 'Box T4: Net VAT Repayable by Revenue'}
                        </p>
                        <p className={`text-2xl font-bold mt-0.5 ${
                          vatData.overallDue.status === 'payable' ? 'text-red-700' : 'text-emerald-700'
                        }`}>
                          {fmtCurr(
                            vatData.overallDue.status === 'payable'
                              ? vatData.overallDue.boxT3NetPayable
                              : vatData.overallDue.boxT4NetRepayable,
                            'EUR'
                          )}
                        </p>
                      </div>
                      <div className="mt-3 pt-3 border-t border-gray-200 space-y-1.5 text-xs text-gray-600">
                        <div className="flex justify-between">
                          <span>T1 (Sales) minus T2 (Purchases):</span>
                          <span className="font-medium text-gray-900">
                            {fmtCurr(vatData.intake.boxT1 - vatData.outgoing.boxT2, 'EUR')}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Paper Filing Deadline:</span>
                          <span className="font-medium text-gray-900">{vatData.statutoryDueDate}</span>
                        </div>
                        <div className="flex justify-between font-medium">
                          <span>ROS Online Deadline:</span>
                          <span className="text-red-700">{vatData.rosDueDate}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Statutory Status:</span>
                          <span className="font-semibold text-gray-900">
                            {vatData.overallDue.status === 'payable' ? 'Remittance Required' : 'Repayment Claimable'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Sub-Tabs for VAT View */}
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200">
                    <div className="border-b border-gray-200 px-4 pt-3 flex gap-2">
                      <button
                        onClick={() => setTaxTabRegister('summary')}
                        className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                          taxTabRegister === 'summary'
                            ? 'border-emerald-600 text-emerald-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        Revenue VAT 3 Form & Rates Schedule
                      </button>
                      <button
                        onClick={() => setTaxTabRegister('intake')}
                        className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
                          taxTabRegister === 'intake'
                            ? 'border-emerald-600 text-emerald-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        Outward Sales Invoices Audit Trail
                        <span className="px-1.5 py-0.2 rounded-full text-xs bg-blue-100 text-blue-800 font-semibold">
                          {vatData.intake.items.length}
                        </span>
                      </button>
                      <button
                        onClick={() => setTaxTabRegister('outgoing')}
                        className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
                          taxTabRegister === 'outgoing'
                            ? 'border-emerald-600 text-emerald-600'
                            : 'border-transparent text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        Inward Deductible VAT Purchases Audit Trail
                        <span className="px-1.5 py-0.2 rounded-full text-xs bg-green-100 text-green-800 font-semibold">
                          {vatData.outgoing.items.length}
                        </span>
                      </button>
                    </div>

                    <div className="p-5">
                      {/* Sub-View: Revenue VAT 3 Form Boxes & Rates Schedule */}
                      {taxTabRegister === 'summary' && (
                        <div className="space-y-6">
                          {/* Official VAT 3 Boxes Grid */}
                          <div>
                            <div className="flex items-center justify-between pb-2 mb-3 border-b border-gray-200">
                              <div>
                                <h4 className="text-sm font-bold text-gray-900">
                                  Revenue Commissioners Ireland &mdash; Form VAT 3 Statutory Return Boxes
                                </h4>
                                <p className="text-xs text-gray-500">
                                  Section 76 & Section 77 of Value-Added Tax Consolidation Act 2010
                                </p>
                              </div>
                              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Revenue Ireland Format
                              </span>
                            </div>
                            <div className="overflow-x-auto border border-gray-200 rounded-lg">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                  <tr>
                                    <th className="py-2.5 px-3">Box Code</th>
                                    <th className="py-2.5 px-3">Statutory Return Description</th>
                                    <th className="py-2.5 px-3">Statutory Basis / Condition</th>
                                    <th className="py-2.5 px-3 text-right">Declared Amount</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  <tr className="hover:bg-gray-50">
                                    <td className="py-2.5 px-3 font-bold text-blue-700">Box T1</td>
                                    <td className="py-2.5 px-3 font-medium text-gray-900">VAT on Sales (Intake)</td>
                                    <td className="py-2.5 px-3 text-gray-500">Output tax on goods and services supplied</td>
                                    <td className="py-2.5 px-3 text-right font-bold text-gray-900">{fmtCurr(vatData.intake.boxT1, 'EUR')}</td>
                                  </tr>
                                  <tr className="hover:bg-gray-50">
                                    <td className="py-2.5 px-3 font-bold text-green-700">Box T2</td>
                                    <td className="py-2.5 px-3 font-medium text-gray-900">VAT on Purchases (Outgoing)</td>
                                    <td className="py-2.5 px-3 text-gray-500">Allowable deductible business inputs under s.59</td>
                                    <td className="py-2.5 px-3 text-right font-bold text-gray-900">{fmtCurr(vatData.outgoing.boxT2, 'EUR')}</td>
                                  </tr>
                                  <tr className={`hover:bg-gray-50 ${vatData.overallDue.status === 'payable' ? 'bg-red-50/50' : ''}`}>
                                    <td className="py-2.5 px-3 font-bold text-red-700">Box T3</td>
                                    <td className="py-2.5 px-3 font-medium text-gray-900">Net VAT Payable to Revenue</td>
                                    <td className="py-2.5 px-3 text-gray-500">Payable if Box T1 exceeds Box T2 (T1 &minus; T2)</td>
                                    <td className="py-2.5 px-3 text-right font-bold text-red-700">{fmtCurr(vatData.overallDue.boxT3NetPayable, 'EUR')}</td>
                                  </tr>
                                  <tr className={`hover:bg-gray-50 ${vatData.overallDue.status === 'repayable' ? 'bg-emerald-50/50' : ''}`}>
                                    <td className="py-2.5 px-3 font-bold text-emerald-700">Box T4</td>
                                    <td className="py-2.5 px-3 font-medium text-gray-900">Net VAT Repayable by Revenue</td>
                                    <td className="py-2.5 px-3 text-gray-500">Repayable if Box T2 exceeds Box T1 (T2 &minus; T1)</td>
                                    <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{fmtCurr(vatData.overallDue.boxT4NetRepayable, 'EUR')}</td>
                                  </tr>
                                  <tr className="hover:bg-gray-50 bg-slate-50/50">
                                    <td className="py-2 px-3 font-semibold text-slate-700">Box E1</td>
                                    <td className="py-2 px-3 text-gray-800">Total value of goods sent to other EU Member States</td>
                                    <td className="py-2 px-3 text-gray-500">Intra-EU Dispatches (Statistical return)</td>
                                    <td className="py-2 px-3 text-right font-medium text-gray-800">{fmtCurr(vatData.statisticalBoxes.boxE1, 'EUR')}</td>
                                  </tr>
                                  <tr className="hover:bg-gray-50 bg-slate-50/50">
                                    <td className="py-2 px-3 font-semibold text-slate-700">Box E2</td>
                                    <td className="py-2 px-3 text-gray-800">Total value of goods received from other EU Member States</td>
                                    <td className="py-2 px-3 text-gray-500">Intra-EU Arrivals (Statistical return)</td>
                                    <td className="py-2 px-3 text-right font-medium text-gray-800">{fmtCurr(vatData.statisticalBoxes.boxE2, 'EUR')}</td>
                                  </tr>
                                  <tr className="hover:bg-gray-50 bg-slate-50/50">
                                    <td className="py-2 px-3 font-semibold text-slate-700">Box ES1</td>
                                    <td className="py-2 px-3 text-gray-800">Total value of services supplied to other EU Member States</td>
                                    <td className="py-2 px-3 text-gray-500">VIES return declaration</td>
                                    <td className="py-2 px-3 text-right font-medium text-gray-800">{fmtCurr(vatData.statisticalBoxes.boxES1, 'EUR')}</td>
                                  </tr>
                                  <tr className="hover:bg-gray-50 bg-slate-50/50">
                                    <td className="py-2 px-3 font-semibold text-slate-700">Box ES2</td>
                                    <td className="py-2 px-3 text-gray-800">Total value of services received from other EU Member States</td>
                                    <td className="py-2 px-3 text-gray-500">Reverse charge applies</td>
                                    <td className="py-2 px-3 text-right font-medium text-gray-800">{fmtCurr(vatData.statisticalBoxes.boxES2, 'EUR')}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* VAT Rates Schedule */}
                          <div>
                            <div className="flex items-center justify-between pb-2 mb-3 border-b border-gray-200">
                              <div>
                                <h4 className="text-sm font-bold text-gray-900">
                                  Schedule of Irish VAT Rates & Turnover Analysis
                                </h4>
                                <p className="text-xs text-gray-500">
                                  Breakdown of turnover across Irish statutory rate categories
                                </p>
                              </div>
                              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-700 border border-gray-200">
                                Rate Band Analysis
                              </span>
                            </div>
                            <div className="overflow-x-auto border border-gray-200 rounded-lg">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                  <tr>
                                    <th className="py-2.5 px-3">Rate Band Description</th>
                                    <th className="py-2.5 px-3">Statutory Rate</th>
                                    <th className="py-2.5 px-3 text-right">Net Turnover</th>
                                    <th className="py-2.5 px-3 text-right">VAT Amount (Box T1)</th>
                                    <th className="py-2.5 px-3 text-right">Gross Turnover</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">Standard Rate Supplies</td>
                                    <td className="py-2.5 px-3 text-gray-600 font-medium">23.0%</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.standard23.netTurnover, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(vatData.intake.rateSchedule.standard23.vatAmount, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.standard23.grossAmount, 'EUR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">Reduced Rate Supplies</td>
                                    <td className="py-2.5 px-3 text-gray-600 font-medium">13.5%</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.reduced135.netTurnover, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(vatData.intake.rateSchedule.reduced135.vatAmount, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.reduced135.grossAmount, 'EUR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">Second Reduced Rate Supplies</td>
                                    <td className="py-2.5 px-3 text-gray-600 font-medium">9.0%</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.secondReduced9.netTurnover, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(vatData.intake.rateSchedule.secondReduced9.vatAmount, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.secondReduced9.grossAmount, 'EUR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">Zero-Rated Supplies (Intra-EU / Exports)</td>
                                    <td className="py-2.5 px-3 text-gray-600 font-medium">0.0%</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.zeroRated.netTurnover, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(0, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.zeroRated.grossAmount, 'EUR')}</td>
                                  </tr>
                                  <tr>
                                    <td className="py-2.5 px-3 font-medium text-gray-800">Exempt Turnover</td>
                                    <td className="py-2.5 px-3 text-gray-600 font-medium">Exempt</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.exempt.netTurnover, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">{fmtCurr(0, 'EUR')}</td>
                                    <td className="py-2.5 px-3 text-right">{fmtCurr(vatData.intake.rateSchedule.exempt.grossAmount, 'EUR')}</td>
                                  </tr>
                                  <tr className="bg-emerald-50/70 font-bold text-emerald-900 border-t-2 border-emerald-200">
                                    <td className="py-3 px-3">Total Turnover & Box T1 Output VAT</td>
                                    <td className="py-3 px-3">All Bands</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(vatData.intake.netTurnover, 'EUR')}</td>
                                    <td className="py-3 px-3 text-right text-emerald-700 text-sm">{fmtCurr(vatData.intake.boxT1, 'EUR')}</td>
                                    <td className="py-3 px-3 text-right">{fmtCurr(vatData.intake.grossTurnover, 'EUR')}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Sub-View: Outward Sales Register (Invoices) */}
                      {taxTabRegister === 'intake' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-bold text-gray-800">
                              Outward VAT Sales Invoices Audit Trail ({vatData.intake.items.length} Invoices)
                            </h4>
                            <span className="text-xs text-gray-500">Reconciled with Box T1</span>
                          </div>
                          <div className="overflow-x-auto border border-gray-200 rounded-lg">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                <tr>
                                  <th className="py-2 px-3">Date</th>
                                  <th className="py-2 px-3">Invoice No.</th>
                                  <th className="py-2 px-3">Customer / Client</th>
                                  <th className="py-2 px-3">VAT Reg No.</th>
                                  <th className="py-2 px-3">Territory</th>
                                  <th className="py-2 px-3">VAT Rate</th>
                                  <th className="py-2 px-3 text-right">Net Amount</th>
                                  <th className="py-2 px-3 text-right">VAT (Box T1)</th>
                                  <th className="py-2 px-3 text-right">Gross Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {vatData.intake.items.length === 0 ? (
                                  <tr>
                                    <td colSpan={9} className="py-8 text-center text-gray-400">
                                      No outward sales invoices recorded in this period.
                                    </td>
                                  </tr>
                                ) : (
                                  vatData.intake.items.map((item) => (
                                    <tr key={item.id} className="hover:bg-gray-50/80">
                                      <td className="py-2 px-3 whitespace-nowrap">{formatDate(item.date, true)}</td>
                                      <td className="py-2 px-3 font-medium text-gray-900">{item.reference_number}</td>
                                      <td className="py-2 px-3 font-medium text-gray-800">{item.customer_name}</td>
                                      <td className="py-2 px-3 text-gray-500">{item.vat_number || 'Unregistered'}</td>
                                      <td className="py-2 px-3">
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                          item.destination_type === 'domestic'
                                            ? 'bg-blue-100 text-blue-700'
                                            : item.destination_type === 'intra-eu'
                                            ? 'bg-emerald-100 text-emerald-700'
                                            : 'bg-amber-100 text-amber-700'
                                        }`}>
                                          {item.destination_type === 'domestic' ? 'IE' : item.destination_type === 'intra-eu' ? 'EU' : 'Export'}
                                        </span>
                                      </td>
                                      <td className="py-2 px-3 text-gray-600">{item.rate_percentage}%</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.net_amount, 'EUR')}</td>
                                      <td className="py-2 px-3 text-right font-semibold text-gray-900">{fmtCurr(item.vat_amount, 'EUR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.gross_amount, 'EUR')}</td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Sub-View: Inward Purchases Register (Expenses) */}
                      {taxTabRegister === 'outgoing' && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-bold text-gray-800">
                              Inward Deductible VAT Purchases Audit Trail ({vatData.outgoing.items.length} Inward Items)
                            </h4>
                            <span className="text-xs text-gray-500">Reconciled with Box T2</span>
                          </div>
                          <div className="overflow-x-auto border border-gray-200 rounded-lg">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                                <tr>
                                  <th className="py-2 px-3">Date</th>
                                  <th className="py-2 px-3">Expense No.</th>
                                  <th className="py-2 px-3">Vendor / Supplier</th>
                                  <th className="py-2 px-3">Category</th>
                                  <th className="py-2 px-3">Origin</th>
                                  <th className="py-2 px-3 text-right">Net Deductible</th>
                                  <th className="py-2 px-3 text-right">VAT (Box T2)</th>
                                  <th className="py-2 px-3 text-right">Gross Spend</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {vatData.outgoing.items.length === 0 ? (
                                  <tr>
                                    <td colSpan={8} className="py-8 text-center text-gray-400">
                                      No inward deductible purchases recorded in this period.
                                    </td>
                                  </tr>
                                ) : (
                                  vatData.outgoing.items.map((item) => (
                                    <tr key={item.id} className="hover:bg-gray-50/80">
                                      <td className="py-2 px-3 whitespace-nowrap">{formatDate(item.date, true)}</td>
                                      <td className="py-2 px-3 font-medium text-gray-900">{item.reference_number}</td>
                                      <td className="py-2 px-3 font-medium text-gray-800">{item.vendor_name}</td>
                                      <td className="py-2 px-3 text-gray-500">{item.category}</td>
                                      <td className="py-2 px-3">
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-700">
                                          {item.origin_type === 'domestic' ? 'IE' : item.origin_type}
                                        </span>
                                      </td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.net_amount, 'EUR')}</td>
                                      <td className="py-2 px-3 text-right font-semibold text-green-700">{fmtCurr(item.vat_amount, 'EUR')}</td>
                                      <td className="py-2 px-3 text-right">{fmtCurr(item.gross_amount, 'EUR')}</td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Statutory Legal Footer */}
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-3.5 text-xs text-gray-600 flex items-start gap-3">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="font-semibold text-gray-900">
                        Irish Statutory Compliance &mdash; Value-Added Tax Consolidation Act 2010 (VATCA 2010)
                      </p>
                      <p className="mt-0.5 text-gray-500">
                        Form VAT 3 return prepared for submission to the Revenue Commissioners Ireland under Section 76 of the VAT Consolidation Act 2010. Registered VAT No: {companySettings?.vat_number || vatData.companySettings.vat_number || 'IE3948210AH'}, CRO No: {companySettings?.cro_number || vatData.companySettings.cro_number || '748192'}. Retain all accounting records and invoices for a minimum statutory period of six years under Section 84 of the Act.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog {...dialogProps} />

      {/* PDF In-App Document Preview Modal */}
      <DocumentPreviewModal
        isOpen={showPreviewModal}
        onClose={() => {
          setShowPreviewModal(false);
          if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
            setPreviewUrl(null);
          }
        }}
        title={
          activeView === 'vat'
            ? `Revenue Ireland Form VAT 3 Statutory Return — ${getPeriodLabel()}`
            : activeView === 'gst'
            ? `Form GSTR-3B Statutory Tax Return — ${getPeriodLabel()}`
            : `${isIrishEntity ? 'Profit & Loss Account' : 'Financial Statement'} — ${getPeriodLabel()}`
        }
        fileName={previewFilename}
        previewUrl={previewUrl}
        mimeType="application/pdf"
        onDownload={() => {
          if (previewUrl) {
            const a = document.createElement('a');
            a.href = previewUrl;
            a.download = previewFilename || 'Financial_Report.pdf';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          }
        }}
      />
    </div>
  );
};

export default FinanceManagement;
