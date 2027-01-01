import React, { useState, useEffect, lazy, Suspense } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  LogOut,
  Database,
  Receipt,
  CreditCard,
  FileText,
  Calendar,
  Clock,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Plus,
  Users,
  TrendingUp,
  RefreshCw,
  FileCheck,
  DollarSign,
  Calculator,
  Bell,
  Award,
  Wallet,
  BarChart3,
  Banknote,
  Landmark,
  LayoutDashboard,
  Layers,
  Gavel,
  Folder,
  Settings,
  Mail,
  UserCheck,
  Target,
  Compass,
  ShieldCheck,
  ShieldAlert,
  LifeBuoy,
  Menu,
  X,
} from 'lucide-react'
import { simpleAuth, SimpleUser } from '../../utils/simpleAuth'
import { isSupabaseConfigured, supabase } from '../../config/supabase'
import { invoiceService } from '../../services/invoiceService'
import { quoteService } from '../../services/quoteService'
import { useCompanyContext } from '../../contexts/CompanyContext'
import { useRolePermissions } from '../../hooks/useRolePermissions'
import { SystemModule } from '../../types/role'
import CompanySelector from '../ui/CompanySelector'
const InvoiceManagement = lazy(() => import('../invoice/InvoiceManagement'))
const PaymentManagement = lazy(() => import('../payment/PaymentManagement').then(m => ({ default: m.PaymentManagement })))
const QuoteManagement = lazy(() => import('../quote/QuoteManagement'))
const ContractManagement = lazy(() => import('../contract/ContractManagement'))
const CustomerManagement = lazy(() => import('../customer/CustomerManagement'))
const Customer360Hub = lazy(() => import('../customer/Customer360Hub').then(m => ({ default: m.Customer360Hub })))
const ProductManagement = lazy(() => import('../product/ProductManagement'))
const LeadManagement = lazy(() => import('../lead/LeadManagement'))
const OpportunityManagement = lazy(() => import('../lead/OpportunityManagement'))
const EmploymentDocuments = lazy(() => import('../hr/EmploymentDocuments'))
const LeaveManagement = lazy(() => import('../hr/LeaveManagement'))
const AttendanceManagement = lazy(() => import('../hr/AttendanceManagement'))
const FullFinalSettlement = lazy(() => import('../hr/FullFinalSettlement'))
const TDSReport = lazy(() => import('../hr/TDSReport'))
const PolicyManagement = lazy(() => import('../hr/PolicyManagement').then(m => ({ default: m.PolicyManagement })))
const AgentTriageDesk = lazy(() => import('../itsm/AgentTriageDesk'))
const RateCardManagement = lazy(() => import('./RateCardManagement'))
const Announcements = lazy(() => import('./Announcements').then(m => ({ default: m.Announcements })))
const PerformanceFeedback = lazy(() => import('./PerformanceFeedback'))
const CompensationManagement = lazy(() => import('./CompensationManagement'))
const ExpenseManagement = lazy(() => import('./ExpenseManagement'))
const FinanceManagement = lazy(() => import('./FinanceManagement'))
const IncomeManagement = lazy(() => import('./IncomeManagement'))
const SubscriptionManagement = lazy(() => import('./SubscriptionManagement'))
const BoardResolutionManagement = lazy(() => import('../boardResolution/BoardResolutionManagement'))
const DocumentLibrary = lazy(() => import('./documents/DocumentLibrary').then(m => ({ default: m.DocumentLibrary })))
const InvoiceSettings = lazy(() => import('./InvoiceSettings'))
const RoleManagement = lazy(() => import('./roles/RoleManagement').then(m => ({ default: m.RoleManagement })))
const CustomerReporting = lazy(() => import('./reporting/CustomerReporting'))
const LeadReporting = lazy(() => import('./reporting/LeadReporting'))
const OpportunityReporting = lazy(() => import('./reporting/OpportunityReporting'))
const SubscriptionReporting = lazy(() => import('./reporting/SubscriptionReporting'))
const QuoteReporting = lazy(() => import('./reporting/QuoteReporting'))
const InvoiceReporting = lazy(() => import('./reporting/InvoiceReporting'))
const HRAttendanceReporting = lazy(() => import('./reporting/HRAttendanceReporting'))
const HRLeaveReporting = lazy(() => import('./reporting/HRLeaveReporting'))
const HRCompensationReporting = lazy(() => import('./reporting/HRCompensationReporting'))
const HRPerformanceReporting = lazy(() => import('./reporting/HRPerformanceReporting'))
const ReportingHub = lazy(() => import('./reporting/ReportingHub'))
import type { InvoiceStats } from '../../types/invoice'
import type { QuoteStats } from '../../types/quote'

interface DashboardStats {
  invoices: InvoiceStats | null;
  quotes: QuoteStats | null;
  contracts: {
    total: number;
    active: number;
  };
  employees: {
    total: number;
    active: number;
  };
  payments: {
    total: number;
    totalAmount: number;
  };
  customers: {
    total: number;
  };
  leads: {
    total: number;
  };
  subscriptions: {
    total: number;
    active: number;
  };
  salarySlips: number;
  documents: number;
  settlements: number;
}

type ActiveView = 'dashboard' | 'invoices' | 'payments' | 'quotes' | 'contracts' | 'rate-cards' | 'announcements' | 'expenses' | 'income' | 'finance' | 'finance-gst' | 'finance-vat' | 'hr-employees' | 'hr-leave' | 'hr-attendance' | 'hr-settlement' | 'hr-tds-report' | 'hr-performance' | 'hr-compensation' | 'hr-policies' | 'itsm-tickets' | 'subscriptions' | 'board-resolutions' | 'documents' | 'settings' | 'roles' | 'users' | 'customers' | 'customer-360' | 'leads' | 'opportunities' | 'products' | 'reporting-hub' | 'reporting-customers' | 'reporting-leads' | 'reporting-opportunities' | 'reporting-subscriptions' | 'reporting-quotes' | 'reporting-invoices' | 'reporting-hr' | 'reporting-hr-attendance' | 'reporting-hr-leave' | 'reporting-hr-compensation' | 'reporting-hr-performance';

// Menu section types
type MenuSection = 'sales' | 'customers' | 'catalog' | 'billing' | 'finance' | 'hr' | 'communication' | 'governance' | 'reporting' | 'configuration' | 'servicedesk';

const SimpleAdminDashboard: React.FC = () => {
  const [user, setUser] = useState<SimpleUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [showSuccessMessage, setShowSuccessMessage] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  // Collapsible menu sections - all open by default
  const [openSections, setOpenSections] = useState<Record<MenuSection, boolean>>({
    sales: true,
    customers: true,
    catalog: true,
    billing: true,
    finance: true,
    hr: true,
    communication: true,
    governance: true,
    reporting: true,
    configuration: true,
    servicedesk: true,
  })
  const [dashboardStats, setDashboardStats] = useState<DashboardStats>({
    invoices: null,
    quotes: null,
    contracts: { total: 0, active: 0 },
    employees: { total: 0, active: 0 },
    payments: { total: 0, totalAmount: 0 },
    customers: { total: 0 },
    leads: { total: 0 },
    subscriptions: { total: 0, active: 0 },
    salarySlips: 0,
    documents: 0,
    settlements: 0
  })
  const [statsLoading, setStatsLoading] = useState(false)
  const { companies, selectedCompany, selectCompany, refreshCompanies } = useCompanyContext()

  const isIrishEntity = Boolean(
    selectedCompany?.country?.code === 'IE' ||
    selectedCompany?.country?.code === 'IRL' ||
    selectedCompany?.country_id === 'IE' ||
    selectedCompany?.country_id === 'IRL' ||
    selectedCompany?.cro_number ||
    selectedCompany?.vat_number
  );

  const currencySymbol = selectedCompany?.country?.currency_symbol || (
    selectedCompany?.country_id === 'IE' || selectedCompany?.country?.code === 'IE' || selectedCompany?.country?.code === 'IRL' ? '€' :
    selectedCompany?.country_id === 'US' || selectedCompany?.country?.code === 'US' || selectedCompany?.country?.code === 'USA' ? '$' :
    selectedCompany?.country_id === 'GB' || selectedCompany?.country_id === 'UK' || selectedCompany?.country?.code === 'GB' ? '£' : '₹'
  )
  const navigate = useNavigate()
  const location = useLocation()

  // Automatically close mobile menu when navigating routes
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

  // Prevent background body scroll when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [mobileMenuOpen])

  // Close mobile menu on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileMenuOpen])
  const pathToView: Record<string, ActiveView> = {
    '/admin': 'dashboard',
    '/admin/invoices': 'invoices',
    '/admin/invoices/list': 'invoices',
    '/admin/invoices/new': 'invoices',
    '/admin/payments': 'payments',
    '/admin/quotes': 'quotes',
    '/admin/contracts': 'contracts',
    '/admin/rate-cards': 'rate-cards',
    '/admin/announcements': 'announcements',
    '/admin/expenses': 'expenses',
    '/admin/income': 'income',
    '/admin/finance': 'finance',
    '/admin/finance/gst': 'finance-gst',
    '/admin/gst': 'finance-gst',
    '/admin/finance/vat': 'finance-vat',
    '/admin/vat': 'finance-vat',
    '/admin/hr/employees': 'hr-employees',
    '/admin/hr/leave': 'hr-leave',
    '/admin/hr/attendance': 'hr-attendance',
    '/admin/hr/settlement': 'hr-settlement',
    '/admin/hr/tds-report': 'hr-tds-report',
    '/admin/hr/performance': 'hr-performance',
    '/admin/hr/compensation': 'hr-compensation',
    '/admin/hr/policies': 'hr-policies',
    '/admin/itsm/tickets': 'itsm-tickets',
    '/admin/subscriptions': 'subscriptions',
    '/admin/subscriptions/plans': 'subscriptions',
    '/admin/subscriptions/subscriptions': 'subscriptions',
    '/admin/subscriptions/list': 'subscriptions',
    '/admin/board-resolutions': 'board-resolutions',
    '/admin/documents': 'documents',
    '/admin/settings': 'settings',
    '/admin/roles': 'roles',
    '/admin/roles/catalog': 'roles',
    '/admin/roles/assignments': 'roles',
    '/admin/roles/matrix': 'roles',
    '/admin/roles/audit': 'roles',
    '/admin/users': 'users',
    '/admin/customers': 'customers',
    '/admin/customer-360': 'customer-360',
    '/admin/leads': 'leads',
    '/admin/opportunities': 'opportunities',
    '/admin/products': 'products',
    '/admin/reporting': 'reporting-hub',
    '/admin/reporting/hub': 'reporting-hub',
    '/admin/reporting/customers': 'reporting-customers',
    '/admin/reporting/leads': 'reporting-leads',
    '/admin/reporting/opportunities': 'reporting-opportunities',
    '/admin/reporting/subscriptions': 'reporting-subscriptions',
    '/admin/reporting/quotes': 'reporting-quotes',
    '/admin/reporting/invoices': 'reporting-invoices',
    '/admin/reporting/hr': 'reporting-hr',
    '/admin/reporting/hr/attendance': 'reporting-hr-attendance',
    '/admin/reporting/hr/leave': 'reporting-hr-leave',
    '/admin/reporting/hr/compensation': 'reporting-hr-compensation',
    '/admin/reporting/hr/performance': 'reporting-hr-performance',
  }

  const getActiveView = (pathname: string): ActiveView => {
    if (pathToView[pathname]) return pathToView[pathname];

    // Prefix matches for subroutes and parameterized actions
    if (pathname.startsWith('/admin/expenses') || pathname.startsWith('/admin/vendors')) return 'expenses';
    if (pathname.startsWith('/admin/income')) return 'income';
    if (pathname.startsWith('/admin/hr/employees')) return 'hr-employees';
    if (pathname.startsWith('/admin/hr/attendance')) return 'hr-attendance';
    if (pathname.startsWith('/admin/hr/leave')) return 'hr-leave';
    if (pathname.startsWith('/admin/hr/compensation')) return 'hr-compensation';
    if (pathname.startsWith('/admin/hr/settlement')) return 'hr-settlement';
    if (pathname.startsWith('/admin/hr/performance')) return 'hr-performance';
    if (pathname.startsWith('/admin/hr/policies')) return 'hr-policies';
    if (pathname.startsWith('/admin/board-resolutions')) return 'board-resolutions';
    if (pathname.startsWith('/admin/invoices')) return 'invoices';
    if (pathname.startsWith('/admin/quotes')) return 'quotes';
    if (pathname.startsWith('/admin/contracts')) return 'contracts';
    if (pathname.startsWith('/admin/products')) return 'products';
    if (pathname.startsWith('/admin/customers')) return 'customers';
    if (pathname.startsWith('/admin/leads')) return 'leads';
    if (pathname.startsWith('/admin/opportunities')) return 'opportunities';
    if (pathname.startsWith('/admin/subscriptions')) return 'subscriptions';
    if (pathname.startsWith('/admin/documents')) return 'documents';
    if (pathname.startsWith('/admin/roles')) return 'roles';

    return 'dashboard';
  };

  const activeView: ActiveView = getActiveView(location.pathname)
  const { can, currentRole, isSuperAdmin } = useRolePermissions()

  const viewModuleMap: Partial<Record<ActiveView, SystemModule>> = {
    'invoices': 'invoices',
    'reporting-hub': 'reporting',
    'reporting-invoices': 'reporting',
    'payments': 'payments',
    'quotes': 'quotes',
    'reporting-quotes': 'reporting',
    'contracts': 'contracts',
    'rate-cards': 'rate_cards',
    'announcements': 'announcements',
    'expenses': 'expenses',
    'income': 'income',
    'finance': 'finance',
    'finance-gst': 'finance',
    'finance-vat': 'finance',
    'hr-employees': 'employees',
    'hr-leave': 'leave',
    'reporting-hr-leave': 'reporting',
    'hr-settlement': 'settlement',
    'hr-tds-report': 'compensation',
    'hr-policies': 'policies',
    'itsm-tickets': 'itsm_tickets',
    'hr-attendance': 'attendance',
    'reporting-hr': 'reporting',
    'reporting-hr-attendance': 'reporting',
    'hr-performance': 'performance',
    'reporting-hr-performance': 'reporting',
    'hr-compensation': 'compensation',
    'reporting-hr-compensation': 'reporting',
    'subscriptions': 'subscriptions',
    'reporting-subscriptions': 'reporting',
    'board-resolutions': 'board_resolutions',
    'documents': 'documents',
    'settings': 'settings',
    'roles': 'roles',
    'users': 'roles',
    'customers': 'customers',
    'customer-360': 'customer_360',
    'reporting-customers': 'reporting',
    'leads': 'leads',
    'reporting-leads': 'reporting',
    'opportunities': 'opportunities',
    'reporting-opportunities': 'reporting',
    'products': 'invoices',
  }

  // Toggle menu section
  const toggleSection = (section: MenuSection) => {
    setOpenSections(prev => ({ ...prev, [section]: !prev[section] }))
  }

  const [reportingSubOpen, setReportingSubOpen] = useState<Record<string, boolean>>({
    hr: true
  })

  const toggleReportingSub = (id: string) => {
    setReportingSubOpen(prev => ({ ...prev, [id]: !prev[id] }))
  }

  // If Supabase is not configured, redirect to login with message
  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
        <div className="sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-white py-8 px-4 shadow sm:rounded-lg sm:px-10">
            <div className="text-center">
              <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-yellow-100">
                <Database className="h-6 w-6 text-yellow-600" />
              </div>
              <h3 className="mt-4 text-lg font-medium text-gray-900">
                Database Not Configured
              </h3>
              <p className="mt-2 text-sm text-gray-600">
                The admin portal requires database configuration to function properly.
              </p>
              <div className="mt-6">
                <button
                  onClick={() => navigate('/')}
                  className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                >
                  Return to Home
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const isAuthenticated = await simpleAuth.isAuthenticated()

        if (!isAuthenticated) {
          console.log('Not authenticated, redirecting to login')
          navigate('/admin/login')
          return
        }

        const currentUser = await simpleAuth.getCurrentUser()
        console.log('Current user:', currentUser)
        setUser(currentUser)
        if (companies.length === 0) {
          refreshCompanies()
        }
      } catch (error) {
        console.error('Auth check failed:', error)
        navigate('/admin/login')
      } finally {
        setIsLoading(false)
      }
    }

    checkAuth()
  }, [navigate, companies.length, refreshCompanies])

  // Load dashboard stats when on dashboard view
  const loadDashboardStats = async () => {
    try {
      setStatsLoading(true)
      const companyId = selectedCompany?.id
      
      // Fetch all stats in parallel
      const [
        invoiceStats,
        quoteStats,
        contractsResult,
        employeesResult,
        paymentsResult,
        salarySlipsResult,
        documentsResult,
        settlementsResult,
        customersResult,
        leadsResult,
        subscriptionsResult
      ] = await Promise.all([
        invoiceService.getInvoiceStats(companyId).catch(() => null),
        quoteService.getQuoteStats(companyId).catch(() => null),
        (async () => {
          try {
            let q = supabase.from('contracts').select('id, status')
            if (companyId) q = q.eq('company_settings_id', companyId)
            const { data } = await q
            return {
              total: data?.length || 0,
              active: data?.filter(c => c.status === 'active').length || 0
            }
          } catch {
            return { total: 0, active: 0 }
          }
        })(),
        (async () => {
          try {
            let q = supabase.from('employees').select('id, employment_status')
            if (companyId) q = q.or(`company_settings_id.eq.${companyId},company_settings_id.is.null`)
            const { data } = await q
            return {
              total: data?.length || 0,
              active: data?.filter(e => e.employment_status === 'active').length || 0
            }
          } catch {
            return { total: 0, active: 0 }
          }
        })(),
        (async () => {
          try {
            const { data } = await supabase
              .from('payments')
              .select('id, amount, invoices!inner(company_settings_id)')

            const filteredPayments = companyId
              ? (data || []).filter((p: any) => p.invoices?.company_settings_id === companyId)
              : (data || [])

            return {
              total: filteredPayments.length,
              totalAmount: filteredPayments.reduce((sum: number, p: any) => sum + (p.amount || 0), 0)
            }
          } catch {
            return { total: 0, totalAmount: 0 }
          }
        })(),
        (async () => {
          try {
            const { count } = await supabase.from('salary_slips').select('id', { count: 'exact', head: true })
            return count || 0
          } catch {
            return 0
          }
        })(),
        (async () => {
          try {
            const { count } = await supabase.from('employment_documents').select('id', { count: 'exact', head: true })
            return count || 0
          } catch {
            return 0
          }
        })(),
        (async () => {
          try {
            const { count } = await supabase.from('full_final_settlements').select('id', { count: 'exact', head: true })
            return count || 0
          } catch {
            return 0
          }
        })(),
        (async () => {
          try {
            let q = supabase.from('customers').select('id', { count: 'exact', head: true })
            if (companyId) q = q.or(`company_settings_id.eq.${companyId},company_settings_id.is.null`)
            const { count } = await q
            return { total: count || 0 }
          } catch {
            return { total: 0 }
          }
        })(),
        (async () => {
          try {
            let q = supabase.from('leads').select('id', { count: 'exact', head: true })
            if (companyId) q = q.eq('company_settings_id', companyId)
            const { count } = await q
            return { total: count || 0 }
          } catch {
            return { total: 0 }
          }
        })(),
        (async () => {
          try {
            let q = supabase.from('customer_subscriptions').select('id, status')
            if (companyId) q = q.eq('company_settings_id', companyId)
            const { data } = await q
            return {
              total: data?.length || 0,
              active: data?.filter(s => s.status === 'active' || s.status === 'ACTIVE').length || 0
            }
          } catch {
            return { total: 0, active: 0 }
          }
        })()
      ])

      setDashboardStats({
        invoices: invoiceStats,
        quotes: quoteStats,
        contracts: contractsResult,
        employees: employeesResult,
        payments: paymentsResult,
        salarySlips: salarySlipsResult,
        documents: documentsResult,
        settlements: settlementsResult,
        customers: customersResult,
        leads: leadsResult,
        subscriptions: subscriptionsResult
      })
    } catch (error) {
      console.error('Error loading dashboard stats:', error)
    } finally {
      setStatsLoading(false)
    }
  }

  useEffect(() => {
    if (activeView === 'dashboard' && user) {
      loadDashboardStats()
    }
  }, [activeView, user, selectedCompany?.id])

  // Auto-hide success message after 10 seconds
  useEffect(() => {
    if (showSuccessMessage) {
      const timer = setTimeout(() => {
        setShowSuccessMessage(false)
      }, 10000)

      return () => clearTimeout(timer)
    }
  }, [showSuccessMessage])

  const handleLogout = async () => {
    try {
      await simpleAuth.logout()
      navigate('/admin/login')
    } catch (error) {
      console.error('Logout failed:', error)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading dashboard...</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">Redirecting to login...</p>
        </div>
      </div>
    )
  }

  // Render main content based on activeView
  const renderMainContent = () => {
    const requiredModule = viewModuleMap[activeView];
    if (requiredModule && !can(requiredModule, 'view') && !isSuperAdmin) {
      return (
        <div className="p-8 max-w-2xl mx-auto my-12 bg-white rounded-3xl border border-rose-100 shadow-xl text-center space-y-4">
          <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto border border-rose-200 shadow-xs">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-black text-gray-900">Access Restricted</h2>
          <p className="text-sm text-gray-600">
            Your assigned role (<span className="font-bold text-indigo-700">{currentRole?.name || 'Assigned Role'}</span>) does not have permission to access the <strong className="text-gray-900 capitalize">{activeView.replace(/-/g, ' ')}</strong> module.
          </p>
          <p className="text-xs text-gray-500">
            If you need access to this section, please contact your Super Administrator (admin@kdadks.com) to update your permissions.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <button
              onClick={() => navigate('/admin')}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-200"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      );
    }

    switch (activeView) {
      case 'invoices':
        return <InvoiceManagement />;
      case 'reporting-hub':
        return <ReportingHub />;
      case 'reporting-invoices':
        return <InvoiceReporting />;
      case 'payments':
        return <PaymentManagement />;
      case 'quotes':
        return <QuoteManagement />;
      case 'reporting-quotes':
        return <QuoteReporting />;
      case 'contracts':
        return <ContractManagement />;
      case 'rate-cards':
        return <RateCardManagement />;
      case 'announcements':
        return <Announcements />;
      case 'expenses':
        return <ExpenseManagement />;
      case 'income':
        return <IncomeManagement />;
      case 'finance':
        return <FinanceManagement initialTab="dashboard" />;
      case 'finance-gst':
        return <FinanceManagement initialTab="gst" />;
      case 'finance-vat':
        return <FinanceManagement initialTab="vat" />;
      case 'hr-employees':
        return <EmploymentDocuments />;
      case 'hr-leave':
        return <LeaveManagement currentUserId={user?.id} />;
      case 'reporting-hr-leave':
        return <HRLeaveReporting />;
      case 'hr-settlement':
        return <FullFinalSettlement />;
      case 'hr-tds-report':
        return <TDSReport />;
      case 'hr-policies':
        return <PolicyManagement />;
      case 'itsm-tickets':
        return <AgentTriageDesk />;
      case 'hr-attendance':
        return <AttendanceManagement />;
      case 'reporting-hr':
      case 'reporting-hr-attendance':
        return <HRAttendanceReporting />;
      case 'hr-performance':
        return <PerformanceFeedback />;
      case 'reporting-hr-performance':
        return <HRPerformanceReporting />;
      case 'hr-compensation':
        return <CompensationManagement />;
      case 'reporting-hr-compensation':
        return <HRCompensationReporting />;
      case 'subscriptions':
        return <SubscriptionManagement />;
      case 'reporting-subscriptions':
        return <SubscriptionReporting />;
      case 'board-resolutions':
        return <BoardResolutionManagement />;
      case 'documents':
        return <DocumentLibrary />;
      case 'settings':
        return <InvoiceSettings />;
      case 'roles':
      case 'users':
        return <RoleManagement />;
      case 'customers':
        return <CustomerManagement />;
      case 'customer-360':
        return <Customer360Hub />;
      case 'reporting-customers':
        return <CustomerReporting />;
      case 'leads':
        return <LeadManagement />;
      case 'reporting-leads':
        return <LeadReporting />;
      case 'opportunities':
        return <OpportunityManagement />;
      case 'reporting-opportunities':
        return <OpportunityReporting />;
      case 'products':
        return <ProductManagement />;
      case 'dashboard':
      default:
        return null;
    }
  };

  const renderSidebarNav = (isMobile: boolean = false) => {
    const isExpanded = isMobile || sidebarOpen;
    const handleNav = (path: string) => {
      navigate(path);
      if (isMobile) {
        setMobileMenuOpen(false);
      }
    };

    return (
      <>
        {/* Dashboard */}
        <li>
          <button
            onClick={() => handleNav('/admin')}
            title={!isExpanded ? 'Dashboard' : undefined}
            className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              activeView === 'dashboard'
                ? 'bg-blue-100 text-blue-700'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            <LayoutDashboard className="w-5 h-5 flex-shrink-0" />
            {isExpanded && <span className="ml-3 truncate">Dashboard</span>}
          </button>
        </li>

        {/* Section: Sales */}
        {(can('leads', 'view') || can('opportunities', 'view') || can('quotes', 'view') || can('contracts', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('sales')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Sales</span>
                  {openSections.sales ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {/* Sales Items */}
            {(openSections.sales || !isExpanded) && (
              <>
                {/* Leads */}
                {(can('leads', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/leads')}
                      title={!isExpanded ? 'Leads' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'leads'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Mail className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Leads</span>}
                    </button>
                  </li>
                )}

                {/* Opportunities */}
                {(can('opportunities', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/opportunities')}
                      title={!isExpanded ? 'Opportunities' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'opportunities'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <TrendingUp className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Opportunities</span>}
                    </button>
                  </li>
                )}

                {/* Quotes */}
                {(can('quotes', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/quotes')}
                      title={!isExpanded ? 'Quotes' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'quotes'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <FileText className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Quotes</span>}
                    </button>
                  </li>
                )}

                {/* Contracts */}
                {(can('contracts', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/contracts')}
                      title={!isExpanded ? 'Contracts' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'contracts'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <FileCheck className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Contracts</span>}
                    </button>
                  </li>
                )}
              </>
            )}
          </>
        )}

        {/* Section: Customers */}
        {(can('customers', 'view') || can('customer_360', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('customers')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Customers</span>
                  {openSections.customers ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {/* Customers Items */}
            {(openSections.customers || !isExpanded) && (
              <>
                {/* Customers */}
                {(can('customers', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/customers')}
                      title={!isExpanded ? 'Customers' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'customers'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Users className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Customers</span>}
                    </button>
                  </li>
                )}

                {/* Customer 360 Hub */}
                {(can('customer_360', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/customer-360')}
                      title={!isExpanded ? 'Customer 360° Hub' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'customer-360'
                          ? 'bg-orange-100 text-orange-800 font-semibold'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Compass className="w-5 h-5 flex-shrink-0 text-orange-600" />
                      {isExpanded && <span className="ml-3 truncate">Customer 360 Hub</span>}
                    </button>
                  </li>
                )}
              </>
            )}
          </>
        )}

        {/* Section: Catalog & Pricing */}
        {(can('invoices', 'view') || can('rate_cards', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('catalog')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Catalog & Pricing</span>
                  {openSections.catalog ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {/* Catalog & Pricing Items */}
            {(openSections.catalog || !isExpanded) && (
              <>
                {/* Products */}
                {(can('invoices', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/products')}
                      title={!isExpanded ? 'Products' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'products'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Layers className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Products</span>}
                    </button>
                  </li>
                )}

                {/* Rate Cards */}
                {(can('rate_cards', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/rate-cards')}
                      title={!isExpanded ? 'Rate Cards' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'rate-cards'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Calculator className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Rate Cards</span>}
                    </button>
                  </li>
                )}
              </>
            )}
          </>
        )}

        {/* Section: Billing & Revenue */}
        {(can('subscriptions', 'view') || can('invoices', 'view') || can('payments', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('billing')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Billing & Revenue</span>
                  {openSections.billing ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {/* Billing & Revenue Items */}
            {(openSections.billing || !isExpanded) && (
              <>
                {/* Subscriptions */}
                {(can('subscriptions', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/subscriptions')}
                      title={!isExpanded ? 'Subscriptions' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'subscriptions'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <RefreshCw className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Subscriptions</span>}
                    </button>
                  </li>
                )}

                {/* Invoices */}
                {(can('invoices', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/invoices')}
                      title={!isExpanded ? 'Invoices' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'invoices'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Receipt className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Invoices</span>}
                    </button>
                  </li>
                )}

                {/* Payments */}
                {(can('payments', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/payments')}
                      title={!isExpanded ? 'Payments' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'payments'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <CreditCard className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Payments</span>}
                    </button>
                  </li>
                )}
              </>
            )}
          </>
        )}

        {/* Section: Finance */}
        {(can('finance', 'view') || can('income', 'view') || can('expenses', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('finance')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Finance</span>
                  {openSections.finance ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {/* Finance Items */}
            {(openSections.finance || !isExpanded) && (
              <>
                {/* Finance Reports */}
                {(can('finance', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/finance')}
                      title={!isExpanded ? 'Finance Reports' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'finance'
                          ? 'bg-green-100 text-green-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <BarChart3 className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Finance Reports</span>}
                    </button>
                  </li>
                )}

                {/* GST Reporting (Indian Entity) */}
                {(can('finance', 'view') || isSuperAdmin) && !isIrishEntity && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/finance/gst')}
                      title={!isExpanded ? 'GST Return (GSTR-3B)' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'finance-gst'
                          ? 'bg-green-100 text-green-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Landmark className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">GST Return (GSTR-3B)</span>}
                    </button>
                  </li>
                )}

                {/* VAT Reporting (Irish Entity) */}
                {(can('finance', 'view') || isSuperAdmin) && isIrishEntity && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/finance/vat')}
                      title={!isExpanded ? 'VAT Return (VAT 3)' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'finance-vat'
                          ? 'bg-green-100 text-green-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Landmark className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">VAT Return (VAT 3)</span>}
                    </button>
                  </li>
                )}

                {/* Income */}
                {(can('income', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/income')}
                      title={!isExpanded ? 'Income' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'income'
                          ? 'bg-green-100 text-green-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <TrendingUp className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Income</span>}
                    </button>
                  </li>
                )}

                {/* Expenses */}
                {(can('expenses', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/expenses')}
                      title={!isExpanded ? 'Expenses' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'expenses'
                          ? 'bg-orange-100 text-orange-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Wallet className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Expenses</span>}
                    </button>
                  </li>
                )}
              </>
            )}
          </>
        )}

        {/* Section: HR & Operations */}
        {(can('employees', 'view') || can('attendance', 'view') || can('leave', 'view') || can('compensation', 'view') || can('performance', 'view') || can('settlement', 'view') || can('policies', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('hr')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>HR & Operations</span>
                  {openSections.hr ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {/* HR & Operations Items */}
            {(openSections.hr || !isExpanded) && (
              <>
                {/* Employees & Docs */}
                {(can('employees', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/employees')}
                      title={!isExpanded ? 'Employees & Docs' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-employees'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Users className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Employees & Docs</span>}
                    </button>
                  </li>
                )}

                {/* Attendance */}
                {(can('attendance', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/attendance')}
                      title={!isExpanded ? 'Attendance' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-attendance'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Clock className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Attendance</span>}
                    </button>
                  </li>
                )}

                {/* Leave Management */}
                {(can('leave', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/leave')}
                      title={!isExpanded ? 'Leave Management' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-leave'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Calendar className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Leave Management</span>}
                    </button>
                  </li>
                )}

                {/* Compensation */}
                {(can('compensation', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/compensation')}
                      title={!isExpanded ? 'Compensation' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-compensation'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Banknote className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Compensation</span>}
                    </button>
                  </li>
                )}

                {/* Reviews & Feedback */}
                {(can('performance', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/performance')}
                      title={!isExpanded ? 'Reviews & Feedback' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-performance'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Award className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Reviews & Feedback</span>}
                    </button>
                  </li>
                )}

                {/* Settlement */}
                {(can('settlement', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/settlement')}
                      title={!isExpanded ? 'Settlement' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-settlement'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <DollarSign className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Settlement</span>}
                    </button>
                  </li>
                )}

                {/* TDS Report */}
                {(can('compensation', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/tds-report')}
                      title={!isExpanded ? 'TDS Report' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-tds-report'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <FileText className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">TDS Report</span>}
                    </button>
                  </li>
                )}

                {/* Policies & SOPs */}
                {(can('policies', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/hr/policies')}
                      title={!isExpanded ? 'Policies & SOPs' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'hr-policies'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <ShieldCheck className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Policies & SOPs</span>}
                    </button>
                  </li>
                )}
              </>
            )}
          </>
        )}

        {/* Section: Service Desk */}
        {(can('itsm_tickets', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('servicedesk')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider hover:bg-indigo-50 dark:hover:bg-gray-800 rounded-md transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <LifeBuoy className="w-4 h-4 text-indigo-600" />
                    <span>Service Desk</span>
                  </span>
                  {openSections.servicedesk ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <div className="my-1 border-t border-gray-200" />
              )}
            </li>

            {(openSections.servicedesk || !isExpanded) && (
              <li>
                <button
                  onClick={() => handleNav('/admin/itsm/tickets')}
                  title={!isExpanded ? 'Support Triage Desk' : undefined}
                  className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                    activeView === 'itsm-tickets'
                      ? 'bg-indigo-100 text-indigo-800 font-bold'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <LifeBuoy className="w-5 h-5 flex-shrink-0 text-indigo-600" />
                  {isExpanded && <span className="ml-3 font-semibold truncate">Support Triage Desk</span>}
                </button>
              </li>
            )}
          </>
        )}

        {/* Section: Communication */}
        {(can('announcements', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('communication')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Communication</span>
                  {openSections.communication ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {(openSections.communication || !isExpanded) && (
              <li>
                <button
                  onClick={() => handleNav('/admin/announcements')}
                  title={!isExpanded ? 'Announcements' : undefined}
                  className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                    activeView === 'announcements'
                      ? 'bg-purple-100 text-purple-700'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <Bell className="w-5 h-5 flex-shrink-0" />
                  {isExpanded && <span className="ml-3 truncate">Announcements</span>}
                </button>
              </li>
            )}
          </>
        )}

        {/* Section: Governance */}
        {(can('board_resolutions', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('governance')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Governance</span>
                  {openSections.governance ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {(openSections.governance || !isExpanded) && (
              <>
                <li>
                  <button
                    onClick={() => handleNav('/admin/board-resolutions')}
                    title={!isExpanded ? 'Board Resolutions' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'board-resolutions'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Gavel className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Board Resolutions</span>}
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => handleNav('/admin/documents')}
                    title={!isExpanded ? 'Document Library' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'documents'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Folder className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Document Library</span>}
                  </button>
                </li>
              </>
            )}
          </>
        )}

        {/* Section: Reporting & Analytics */}
        {(can('reporting', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('reporting')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Reporting & Analytics</span>
                  {openSections.reporting ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {(openSections.reporting || !isExpanded) && (
              <>
                <li>
                  <button
                    onClick={() => handleNav('/admin/reporting/hub')}
                    title={!isExpanded ? 'Reporting Hub' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'reporting-hub'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <BarChart3 className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Reporting Hub</span>}
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => handleNav('/admin/reporting/customers')}
                    title={!isExpanded ? 'Customer Reporting' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'reporting-customers'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Users className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Customer Reporting</span>}
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => handleNav('/admin/reporting/leads')}
                    title={!isExpanded ? 'Lead Reporting' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'reporting-leads'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Mail className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Lead Reporting</span>}
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => handleNav('/admin/reporting/opportunities')}
                    title={!isExpanded ? 'Opportunity Reporting' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'reporting-opportunities'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Target className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Opportunity Reporting</span>}
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => handleNav('/admin/reporting/subscriptions')}
                    title={!isExpanded ? 'Subscription Reporting' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'reporting-subscriptions'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Wallet className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Subscription Reporting</span>}
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => handleNav('/admin/reporting/quotes')}
                    title={!isExpanded ? 'Quote Reporting' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'reporting-quotes'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <FileText className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Quote Reporting</span>}
                  </button>
                </li>

                <li>
                  <button
                    onClick={() => handleNav('/admin/reporting/invoices')}
                    title={!isExpanded ? 'Invoice Reporting' : undefined}
                    className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                      activeView === 'reporting-invoices'
                        ? 'bg-blue-100 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Receipt className="w-5 h-5 flex-shrink-0" />
                    {isExpanded && <span className="ml-3 truncate">Invoice Reporting</span>}
                  </button>
                </li>

                {/* HR Reporting Submenu */}
                <li>
                  {isExpanded ? (
                    <button
                      onClick={() => toggleReportingSub('hr')}
                      className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView.startsWith('reporting-hr')
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <span className="flex items-center">
                        <UserCheck className="w-5 h-5 flex-shrink-0" />
                        <span className="ml-3 truncate">HR Reporting</span>
                      </span>
                      {reportingSubOpen['hr'] ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                  ) : (
                    <button
                      onClick={() => handleNav('/admin/reporting/hr')}
                      title="HR Reporting"
                      className={`w-full flex items-center justify-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView.startsWith('reporting-hr')
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <UserCheck className="w-5 h-5 flex-shrink-0" />
                    </button>
                  )}
                  {(reportingSubOpen['hr'] || !isExpanded) && (
                    <ul className="mt-1 ml-4 space-y-1 border-l-2 border-gray-200 pl-2">
                      <li>
                        <button
                          onClick={() => handleNav('/admin/reporting/hr/attendance')}
                          className={`w-full flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                            activeView === 'reporting-hr-attendance'
                              ? 'bg-blue-100 text-blue-700'
                              : 'text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          Employee Attendance
                        </button>
                      </li>
                      <li>
                        <button
                          onClick={() => handleNav('/admin/reporting/hr/leave')}
                          className={`w-full flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                            activeView === 'reporting-hr-leave'
                              ? 'bg-blue-100 text-blue-700'
                              : 'text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          Leave
                        </button>
                      </li>
                      <li>
                        <button
                          onClick={() => handleNav('/admin/reporting/hr/compensation')}
                          className={`w-full flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                            activeView === 'reporting-hr-compensation'
                              ? 'bg-blue-100 text-blue-700'
                              : 'text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          Compensation
                        </button>
                      </li>
                      <li>
                        <button
                          onClick={() => handleNav('/admin/reporting/hr/performance')}
                          className={`w-full flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                            activeView === 'reporting-hr-performance'
                              ? 'bg-blue-100 text-blue-700'
                              : 'text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          Review & Feedback
                        </button>
                      </li>
                    </ul>
                  )}
                </li>
              </>
            )}
          </>
        )}

        {/* Section: Configuration */}
        {(can('settings', 'view') || can('roles', 'view') || isSuperAdmin) && (
          <>
            <li className="pt-3">
              {isExpanded ? (
                <button
                  onClick={() => toggleSection('configuration')}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span>Settings</span>
                  {openSections.configuration ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <hr className="border-gray-200 my-2" />
              )}
            </li>

            {(openSections.configuration || !isExpanded) && (
              <>
                {(can('settings', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/settings')}
                      title={!isExpanded ? 'Settings' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'settings'
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <Settings className="w-5 h-5 flex-shrink-0" />
                      {isExpanded && <span className="ml-3 truncate">Settings</span>}
                    </button>
                  </li>
                )}

                {(can('roles', 'view') || isSuperAdmin) && (
                  <li>
                    <button
                      onClick={() => handleNav('/admin/roles')}
                      title={!isExpanded ? 'Roles & Permissions' : undefined}
                      className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                        activeView === 'roles' || activeView === 'users'
                          ? 'bg-indigo-100 text-indigo-700 font-semibold'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <ShieldCheck className="w-5 h-5 flex-shrink-0 text-indigo-600" />
                      {isExpanded && <span className="ml-3 truncate">Roles & Permissions</span>}
                    </button>
                  </li>
                )}
              </>
            )}
          </>
        )}
      </>
    );
  };

  const renderSidebarFooter = (isMobile: boolean = false) => {
    const isExpanded = isMobile || sidebarOpen;
    return (
      <div className="border-t border-gray-200 p-4 flex-shrink-0 bg-white">
        {isExpanded && user && (
          <div className="mb-3">
            <p className="text-xs text-gray-500">Logged in as:</p>
            <p className="text-sm font-medium text-gray-900 truncate">{user.email}</p>
            <div className="mt-1">
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                {currentRole?.name || (isSuperAdmin ? 'Super Admin' : 'Standard User')}
              </span>
            </div>
          </div>
        )}
        <button
          onClick={handleLogout}
          title={!isExpanded ? 'Logout' : undefined}
          className={`w-full flex items-center ${!isExpanded ? 'justify-center' : ''} px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-md transition-colors`}
        >
          <LogOut className="w-5 h-5 flex-shrink-0 text-red-600" />
          {isExpanded && <span className="ml-3 font-medium">Logout</span>}
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-100 flex relative w-full overflow-x-hidden">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-gray-900/50 backdrop-blur-xs z-40 lg:hidden transition-opacity duration-300"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile Navigation Drawer */}
      <div 
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-white shadow-2xl flex flex-col h-full transform transition-transform duration-300 ease-in-out lg:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Admin Navigation"
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-gray-200 flex-shrink-0 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-xs">
              K
            </div>
            <div>
              <h1 className="text-base font-bold text-gray-900 leading-tight">Admin Portal</h1>
              <p className="text-[10px] text-gray-500">Kdadks Management</p>
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="p-2 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 py-4 overflow-y-auto min-h-0">
          <ul className="space-y-1 px-3">
            {renderSidebarNav(true)}
          </ul>
        </nav>

        {renderSidebarFooter(true)}
      </div>

      {/* Desktop Sidebar (hidden on mobile/tablet, visible on lg+) */}
      <aside 
        className={`hidden lg:flex flex-col h-screen sticky top-0 flex-shrink-0 bg-white shadow-lg transition-all duration-300 z-30 ${
          sidebarOpen ? 'w-64' : 'w-20'
        }`}
      >
        {/* Desktop Sidebar Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-gray-200 flex-shrink-0">
          {sidebarOpen && (
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center text-white font-bold text-xs shadow-xs">
                K
              </div>
              <h1 className="text-base font-bold text-gray-900">Admin Portal</h1>
            </div>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className={`p-2 rounded-md hover:bg-gray-100 transition-colors ${!sidebarOpen ? 'mx-auto' : ''}`}
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            {sidebarOpen ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
          </button>
        </div>

        {/* Desktop Sidebar Navigation */}
        <nav className="flex-1 py-4 overflow-y-auto min-h-0">
          <ul className="space-y-1 px-2">
            {renderSidebarNav(false)}
          </ul>
        </nav>

        {renderSidebarFooter(false)}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen bg-gray-100">
        {/* Top Header */}
        <header className="bg-white shadow-xs border-b border-gray-200 min-h-16 py-2 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Mobile hamburger menu toggle button */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 flex-shrink-0"
              aria-label="Open navigation menu"
              title="Open menu"
            >
              <Menu className="w-6 h-6" />
            </button>
            <h2 className="text-base sm:text-lg md:text-xl font-bold text-gray-900 capitalize truncate">
              {activeView === 'dashboard' ? 'Dashboard' : 
               activeView.startsWith('reporting-') ? activeView.replace('reporting-', '').replace(/-/g, ' ') :
               activeView.replace(/-/g, ' ')}
            </h2>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <CompanySelector
              companies={companies}
              selectedId={selectedCompany?.id ?? null}
              onChange={selectCompany}
              className="max-w-[150px] xs:max-w-[200px] sm:max-w-xs text-xs sm:text-sm"
            />
          </div>
        </header>

        {/* Main Content Area */}
        <main className="p-3 sm:p-4 md:p-6 flex-1 min-w-0 overflow-y-auto">
          {/* Success Message */}
          {showSuccessMessage && (
            <div className="mb-6 bg-green-50 border border-green-200 rounded-lg p-4 transition-all duration-500 ease-in-out">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <svg className="h-5 w-5 text-green-400" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                </div>
                <div className="ml-3 flex-1">
                  <p className="text-sm font-medium text-green-800">
                    Authentication Success! You are now logged in to the admin dashboard.
                  </p>
                  <p className="text-sm text-green-700 mt-1">
                    Logged in as: <strong>{user.email}</strong>
                  </p>
                </div>
                <div className="ml-3 flex-shrink-0">
                  <button
                    onClick={() => setShowSuccessMessage(false)}
                    className="inline-flex text-green-400 hover:text-green-600 focus:outline-none focus:text-green-600 transition-colors duration-200"
                  >
                    <span className="sr-only">Dismiss</span>
                    <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Dashboard Overview or Other Views */}
          {activeView === 'dashboard' ? (
            <div>
              {/* Refresh Button */}
              <div className="flex justify-end mb-4">
                <button
                  onClick={loadDashboardStats}
                  disabled={statsLoading}
                  className="flex items-center px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 mr-2 ${statsLoading ? 'animate-spin' : ''}`} />
                  Refresh Stats
                </button>
              </div>

              {/* Overview Section 1: Sales & Customer Operations */}
              {(can('leads', 'view') || can('quotes', 'view') || can('customer_360', 'view') || can('contracts', 'view') || isSuperAdmin) && (
                <div className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">Sales & Customer Operations</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                    {/* Leads Card */}
                    {(can('leads', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/leads')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Leads & Pipeline</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.leads.total}
                            </p>
                            <p className="text-xs text-blue-600 mt-1">Active CRM Prospects</p>
                          </div>
                          <Mail className="w-8 h-8 text-blue-600" />
                        </div>
                      </div>
                    )}

                    {/* Quotes Card */}
                    {(can('quotes', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/quotes')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Quotes & Proposals</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : (dashboardStats.quotes?.total_quotes || 0)}
                            </p>
                            <p className="text-xs text-green-600 mt-1">
                              {dashboardStats.quotes?.accepted_quotes || 0} Accepted
                            </p>
                          </div>
                          <FileText className="w-8 h-8 text-purple-600" />
                        </div>
                      </div>
                    )}

                    {/* Customer 360 Hub Card */}
                    {(can('customer_360', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow border-l-4 border-l-orange-500"
                        onClick={() => navigate('/admin/customer-360')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Customers & 360° Hub</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.customers.total}
                            </p>
                            <p className="text-xs text-orange-600 mt-1 font-medium">Single Pane Overview</p>
                          </div>
                          <Compass className="w-8 h-8 text-orange-600" />
                        </div>
                      </div>
                    )}

                    {/* Contracts Card */}
                    {(can('contracts', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/contracts')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Client Contracts</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.contracts.total}
                            </p>
                            <p className="text-xs text-cyan-600 mt-1">
                              {dashboardStats.contracts.active} Active Contracts
                            </p>
                          </div>
                          <FileCheck className="w-8 h-8 text-cyan-600" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Overview Section 2: Catalog, Billing & Revenue */}
              {(can('invoices', 'view') || can('payments', 'view') || can('subscriptions', 'view') || can('finance', 'view') || isSuperAdmin) && (
                <div className="mb-6">
                  <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">Billing & Revenue</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                    {/* Invoices Card */}
                    {(can('invoices', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/invoices')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Invoices</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : (dashboardStats.invoices?.total_invoices || 0)}
                            </p>
                            <p className="text-xs text-green-600 mt-1">
                              {dashboardStats.invoices?.paid_invoices || 0} Paid Invoices
                            </p>
                          </div>
                          <Receipt className="w-8 h-8 text-blue-600" />
                        </div>
                      </div>
                    )}

                    {/* Payments Card */}
                    {(can('payments', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/payments')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Payments Collection</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.payments.total}
                            </p>
                            <p className="text-xs text-green-600 mt-1">
                              {currencySymbol}{(dashboardStats.payments.totalAmount || 0).toLocaleString()}
                            </p>
                          </div>
                          <CreditCard className="w-8 h-8 text-green-600" />
                        </div>
                      </div>
                    )}

                    {/* Subscriptions Card */}
                    {(can('subscriptions', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/subscriptions')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Subscriptions</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.subscriptions.total}
                            </p>
                            <p className="text-xs text-indigo-600 mt-1">
                              {dashboardStats.subscriptions.active} Active Recurring
                            </p>
                          </div>
                          <RefreshCw className="w-8 h-8 text-indigo-600" />
                        </div>
                      </div>
                    )}

                    {/* Revenue Card */}
                    {(can('finance', 'view') || can('invoices', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/finance')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Total Revenue</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {currencySymbol}{statsLoading ? '...' : ((dashboardStats.invoices?.total_revenue || 0).toLocaleString())}
                            </p>
                            <p className="text-xs text-amber-600 mt-1">
                              Pending: {currencySymbol}{(dashboardStats.invoices?.pending_amount || 0).toLocaleString()}
                            </p>
                          </div>
                          <TrendingUp className="w-8 h-8 text-emerald-600" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Overview Section 3: Finance, HR & Operations */}
              {(can('employees', 'view') || can('compensation', 'view') || can('settlement', 'view') || isSuperAdmin) && (
                <div className="mb-8">
                  <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">HR & Operations</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                    {/* Employees Card */}
                    {(can('employees', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/hr/employees')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Employees</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.employees.total}
                            </p>
                            <p className="text-xs text-green-600 mt-1">
                              {dashboardStats.employees.active} Active Staff
                            </p>
                          </div>
                          <Users className="w-8 h-8 text-orange-600" />
                        </div>
                      </div>
                    )}

                    {/* Documents Card */}
                    {(can('employees', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/hr/employees')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">HR Documents</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.documents}
                            </p>
                            <p className="text-xs text-indigo-600 mt-1">Employment Records</p>
                          </div>
                          <FileCheck className="w-8 h-8 text-indigo-600" />
                        </div>
                      </div>
                    )}

                    {/* Salary Slips Card */}
                    {(can('compensation', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/hr/compensation')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Salary Slips</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.salarySlips}
                            </p>
                            <p className="text-xs text-blue-600 mt-1">Payroll Records</p>
                          </div>
                          <DollarSign className="w-8 h-8 text-blue-600" />
                        </div>
                      </div>
                    )}

                    {/* Settlement Card */}
                    {(can('settlement', 'view') || isSuperAdmin) && (
                      <div 
                        className="bg-white p-6 rounded-lg shadow-sm border border-gray-200 cursor-pointer hover:shadow-md transition-shadow"
                        onClick={() => navigate('/admin/hr/settlement')}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">F&F Settlements</p>
                            <p className="text-2xl font-semibold text-gray-900 mt-1">
                              {statsLoading ? '...' : dashboardStats.settlements}
                            </p>
                            <p className="text-xs text-red-600 mt-1">Exit Calculations</p>
                          </div>
                          <DollarSign className="w-8 h-8 text-purple-600" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Quick Actions */}
              <div className="bg-white p-4 sm:p-6 rounded-lg shadow-sm border border-gray-200 mb-8">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h3>
                <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 gap-3 sm:gap-4">
                  {/* Customer 360 */}
                  {(can('customer_360', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/customer-360')}
                      className="flex flex-col items-center p-3 bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-orange-100 rounded-full flex items-center justify-center mb-2">
                        <Compass className="w-5 h-5 text-orange-600" />
                      </div>
                      <span className="text-xs font-medium text-orange-700 text-center">Customer 360</span>
                    </button>
                  )}

                  {/* Leads */}
                  {(can('leads', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/leads')}
                      className="flex flex-col items-center p-3 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center mb-2">
                        <Mail className="w-5 h-5 text-blue-600" />
                      </div>
                      <span className="text-xs font-medium text-blue-700 text-center">Leads</span>
                    </button>
                  )}

                  {/* Create Invoice */}
                  {(can('invoices', 'create') || can('invoices', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/invoices')}
                      className="flex flex-col items-center p-3 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center mb-2">
                        <Receipt className="w-5 h-5 text-blue-600" />
                      </div>
                      <span className="text-xs font-medium text-blue-700 text-center">New Invoice</span>
                    </button>
                  )}

                  {/* Create Quote */}
                  {(can('quotes', 'create') || can('quotes', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/quotes')}
                      className="flex flex-col items-center p-3 bg-purple-50 rounded-lg hover:bg-purple-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-purple-100 rounded-full flex items-center justify-center mb-2">
                        <FileText className="w-5 h-5 text-purple-600" />
                      </div>
                      <span className="text-xs font-medium text-purple-700 text-center">New Quote</span>
                    </button>
                  )}

                  {/* Create Contract */}
                  {(can('contracts', 'create') || can('contracts', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/contracts')}
                      className="flex flex-col items-center p-3 bg-cyan-50 rounded-lg hover:bg-cyan-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-cyan-100 rounded-full flex items-center justify-center mb-2">
                        <FileCheck className="w-5 h-5 text-cyan-600" />
                      </div>
                      <span className="text-xs font-medium text-cyan-700 text-center">New Contract</span>
                    </button>
                  )}

                  {/* Subscriptions */}
                  {(can('subscriptions', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/subscriptions')}
                      className="flex flex-col items-center p-3 bg-indigo-50 rounded-lg hover:bg-indigo-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-indigo-100 rounded-full flex items-center justify-center mb-2">
                        <RefreshCw className="w-5 h-5 text-indigo-600" />
                      </div>
                      <span className="text-xs font-medium text-indigo-700 text-center">Subscriptions</span>
                    </button>
                  )}

                  {/* Add Employee */}
                  {(can('employees', 'create') || can('employees', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/hr/employees')}
                      className="flex flex-col items-center p-3 bg-emerald-50 rounded-lg hover:bg-emerald-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-emerald-100 rounded-full flex items-center justify-center mb-2">
                        <Plus className="w-5 h-5 text-emerald-600" />
                      </div>
                      <span className="text-xs font-medium text-emerald-700 text-center">Add Employee</span>
                    </button>
                  )}

                  {/* Finance Reports */}
                  {(can('finance', 'view') || isSuperAdmin) && (
                    <button
                      onClick={() => navigate('/admin/finance')}
                      className="flex flex-col items-center p-3 bg-green-50 rounded-lg hover:bg-green-100 transition-colors"
                    >
                      <div className="w-9 h-9 bg-green-100 rounded-full flex items-center justify-center mb-2">
                        <BarChart3 className="w-5 h-5 text-green-600" />
                      </div>
                      <span className="text-xs font-medium text-green-700 text-center">Finance Reports</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Recent Activity / Welcome Message */}
              <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200">
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Welcome to Admin Dashboard</h3>
                <p className="text-gray-600 mb-4">
                  Use the sidebar navigation or quick actions above to manage invoices, payments, quotes, and HR operations.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                  <div className="bg-blue-50 p-4 rounded-lg">
                    <h4 className="font-medium text-blue-900 mb-2">Invoice Status Summary</h4>
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Draft:</span>
                        <span className="font-medium">{dashboardStats.invoices?.draft_invoices || 0}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Sent:</span>
                        <span className="font-medium">{dashboardStats.invoices?.sent_invoices || 0}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Overdue:</span>
                        <span className="font-medium text-red-600">{dashboardStats.invoices?.overdue_invoices || 0}</span>
                      </div>
                    </div>
                  </div>
                  <div className="bg-purple-50 p-4 rounded-lg">
                    <h4 className="font-medium text-purple-900 mb-2">Quote Status Summary</h4>
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Pending:</span>
                        <span className="font-medium">{(dashboardStats.quotes?.draft_quotes || 0) + (dashboardStats.quotes?.sent_quotes || 0)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Accepted:</span>
                        <span className="font-medium text-green-600">{dashboardStats.quotes?.accepted_quotes || 0}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Converted:</span>
                        <span className="font-medium">{dashboardStats.quotes?.converted_quotes || 0}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <Suspense fallback={
                <div className="flex items-center justify-center p-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
                </div>
              }>
                {renderMainContent()}
              </Suspense>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default SimpleAdminDashboard
