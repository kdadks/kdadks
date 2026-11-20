import React, { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Header from './Header'
import Hero from './Hero'
import Features from './Features'
import About from './About'
import Services from './Services'
import Testimonials from './Testimonials'
import Contact from './Contact'
import Footer from './Footer'
import SEO from './SEO'
import SEOContent from './SEOContent'
import ScrollToTop from './ScrollToTop'
import { ToastProvider } from './ui/ToastProvider'
import { CompanyProvider } from '../contexts/CompanyContext'
import { ActionProgressProvider } from '../contexts/ActionProgressContext'

// Loading component
const LoadingFallback = () => (
  <div className="flex items-center justify-center min-h-screen">
    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-600"></div>
  </div>
)

// Lazy load large components
const Team = lazy(() => import('./Team'))
const PrivacyPolicy = lazy(() => import('./PrivacyPolicy'))
const TermsConditions = lazy(() => import('./TermsConditions'))
const ShippingPolicy = lazy(() => import('./ShippingPolicy'))
const CancellationRefund = lazy(() => import('./CancellationRefund'))
const CustomerSupport = lazy(() => import('./CustomerSupport'))
const ServiceInquiry = lazy(() => import('./ServiceInquiry'))
const BookConsultation = lazy(() => import('./BookConsultation'))
const Partnership = lazy(() => import('./Partnership'))
const CustomerPortal = lazy(() => import('./itsm/CustomerPortal'))
const AgentTriageDesk = lazy(() => import('./itsm/AgentTriageDesk'))
const ProtectedITSMRoute = lazy(() => import('./itsm/ProtectedITSMRoute'))

// Admin Components (directly imported - manual chunking handles code splitting)
import AdminLogin from './admin/AdminLogin'
import SimpleAdminDashboard from './admin/SimpleAdminDashboard'

// Employee Portal Components (directly imported - manual chunking handles code splitting)
import EmployeeLayout from './employee/EmployeeLayout'
import EmployeeDashboard from './employee/EmployeeDashboard'
import LeaveManagement from './employee/LeaveManagement'
import AttendanceMarking from './employee/AttendanceMarking'
import EmployeeProfile from './employee/EmployeeProfile'
import EmployeeSalarySlips from './employee/EmployeeSalarySlips'
import EmployeeDocuments from './employee/EmployeeDocuments'
import EmployeePerformanceFeedback from './employee/EmployeePerformanceFeedback'
import EmployeeCompensation from './employee/EmployeeCompensation'
import EmployeeLogin from './employee/EmployeeLogin'
import ChangePassword from './employee/ChangePassword'
import ProtectedEmployeeRoute from './employee/ProtectedEmployeeRoute'

// Payment Gateway Components (directly imported - manual chunking handles code splitting)
import { CheckoutPage } from './payment/CheckoutPage'
import { PaymentSuccessPage } from './payment/PaymentSuccessPage'
import { PaymentPage } from './payment/PaymentPage'

// Home page component
const HomePage = () => (
  <div className="min-h-screen bg-white">
    <SEO page="home" />
    <SEOContent />
    <Header />
    <main>
      <Hero />
      <Features />
      <About />
      <Services />
      <Testimonials />
      <Contact />
    </main>
    <Footer />
  </div>
)

// Privacy policy page
const PrivacyPage = () => (
  <div className="min-h-screen bg-white">
    <SEO page="privacy" />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <PrivacyPolicy />
    </Suspense>
    <Footer />
  </div>
)

// Terms page
const TermsPage = () => (
  <div className="min-h-screen bg-white">
    <SEO page="terms" />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <TermsConditions />
    </Suspense>
    <Footer />
  </div>
)

// Shipping policy page
const ShippingPage = () => (
  <div className="min-h-screen bg-white">
    <SEO customData={{ title: "Shipping Policy - Kdadks", description: "Shipping and delivery policy for Kdadks services including fashion products from Nirchal and other physical goods." }} />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <ShippingPolicy />
    </Suspense>
    <Footer />
  </div>
)

// Refund policy page
const RefundPage = () => (
  <div className="min-h-screen bg-white">
    <SEO customData={{ title: "Cancellation & Refund Policy - Kdadks", description: "Cancellation and refund policy for Kdadks services across IT consulting, healthcare, fashion, and travel sectors." }} />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <CancellationRefund />
    </Suspense>
    <Footer />
  </div>
)

// Team page
const TeamPage = () => (
  <div className="min-h-screen bg-white">
    <SEO customData={{ title: "Our Team - Kdadks", description: "Meet the expert team behind Kdadks' success across IT consulting, healthcare, fashion, and travel industries." }} />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <Team />
    </Suspense>
    <Footer />
  </div>
)

// Customer Support page
const CustomerSupportPage = () => (
  <div className="min-h-screen bg-white">
    <SEO customData={{ title: "Customer Support - Kdadks", description: "Get comprehensive customer support for all Kdadks services including IT Wala, Ayuh Clinic, Nirchal, and Raahirides." }} />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <CustomerSupport />
    </Suspense>
    <Footer />
  </div>
)

// Service Inquiry page
const ServiceInquiryPage = () => (
  <div className="min-h-screen bg-white">
    <SEO customData={{ title: "Service Inquiry - Kdadks", description: "Explore our comprehensive services across IT, healthcare, fashion, and travel. Get detailed information and request quotes." }} />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <ServiceInquiry />
    </Suspense>
    <Footer />
  </div>
)

// Book Consultation page
const BookConsultationPage = () => (
  <div className="min-h-screen bg-white">
    <SEO customData={{ title: "Book Consultation - Kdadks", description: "Schedule consultations with our experts across IT, healthcare, fashion, and travel services." }} />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <BookConsultation />
    </Suspense>
    <Footer />
  </div>
)

// Partnership page
const PartnershipPage = () => (
  <div className="min-h-screen bg-white">
    <SEO customData={{ title: "Partnership Opportunities - Kdadks", description: "Explore partnership opportunities with Kdadks across technology, healthcare, fashion, and travel sectors." }} />
    <Header />
    <Suspense fallback={<LoadingFallback />}>
      <Partnership />
    </Suspense>
    <Footer />
  </div>
)

const Router = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <ToastProvider>
        <ActionProgressProvider>
          <CompanyProvider>
            <Suspense fallback={<LoadingFallback />}>
              <Routes>
              {/* Main site routes */}
              <Route path="/" element={<HomePage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/shipping" element={<ShippingPage />} />
              <Route path="/refund" element={<RefundPage />} />
              <Route path="/team" element={<TeamPage />} />
              
              {/* Support routes */}
              <Route path="/support" element={<CustomerSupportPage />} />
              <Route path="/service-inquiry" element={<ServiceInquiryPage />} />
              <Route path="/consultation" element={<BookConsultationPage />} />
              <Route path="/partnership" element={<PartnershipPage />} />
              
              {/* Admin routes */}
              <Route path="/admin/login" element={<AdminLogin />} />
              <Route path="/admin" element={<SimpleAdminDashboard />} />
              <Route path="/admin/invoices" element={<SimpleAdminDashboard />} />
              <Route path="/admin/invoices/list" element={<SimpleAdminDashboard />} />
              <Route path="/admin/invoices/new" element={<SimpleAdminDashboard />} />
              <Route path="/admin/payments" element={<SimpleAdminDashboard />} />
              {/* Quotes routes */}
              <Route path="/admin/quotes" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/dashboard" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/list" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/quotes" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/new" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/view/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/quotes/*" element={<SimpleAdminDashboard />} />

              {/* Contracts routes */}
              <Route path="/admin/contracts" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/dashboard" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/list" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/contracts" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/templates" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/view/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/contracts/*" element={<SimpleAdminDashboard />} />
              <Route path="/admin/rate-cards" element={<SimpleAdminDashboard />} />
              <Route path="/admin/announcements" element={<SimpleAdminDashboard />} />
              
              {/* Expense & Vendor routes */}
              <Route path="/admin/expenses" element={<SimpleAdminDashboard />} />
              <Route path="/admin/expenses/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/expenses/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/expenses/vendors" element={<SimpleAdminDashboard />} />
              <Route path="/admin/expenses/vendors/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/expenses/vendors/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/expenses/*" element={<SimpleAdminDashboard />} />
              <Route path="/admin/vendors" element={<SimpleAdminDashboard />} />
              <Route path="/admin/vendors/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/vendors/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/vendors/*" element={<SimpleAdminDashboard />} />

              {/* Income routes */}
              <Route path="/admin/income" element={<SimpleAdminDashboard />} />
              <Route path="/admin/income/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/income/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/income/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/finance" element={<SimpleAdminDashboard />} />
              <Route path="/admin/finance/gst" element={<SimpleAdminDashboard />} />
              <Route path="/admin/finance/vat" element={<SimpleAdminDashboard />} />
              <Route path="/admin/gst" element={<SimpleAdminDashboard />} />
              <Route path="/admin/vat" element={<SimpleAdminDashboard />} />

              {/* HR routes with dedicated tab & action routes */}
              <Route path="/admin/hr/employees" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/employees/list" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/employees/salary-slips" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/employees/documents" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/employees/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/employees/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/employees/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/hr/leave" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/leave/applications" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/leave/balances" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/leave/allocate" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/leave/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/hr/attendance" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/attendance/calendar" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/attendance/records" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/attendance/summary" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/attendance/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/hr/settlement" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/settlement/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/settlement/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/settlement/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/hr/tds-report" element={<SimpleAdminDashboard />} />

              <Route path="/admin/hr/performance" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/performance/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/performance/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/performance/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/hr/compensation" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/compensation/details" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/compensation/increments" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/compensation/bonuses" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/compensation/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/hr/policies" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/policies/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/policies/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/hr/policies/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/itsm/tickets" element={<SimpleAdminDashboard />} />

              {/* Subscriptions routes */}
              <Route path="/admin/subscriptions" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/plans" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/plans/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/plans/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/plan/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/plan/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/list" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/subscriptions" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/subscriptions/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/subscriptions/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/subscriptions/*" element={<SimpleAdminDashboard />} />

              {/* Board Resolutions routes */}
              <Route path="/admin/board-resolutions" element={<SimpleAdminDashboard />} />
              <Route path="/admin/board-resolutions/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/board-resolutions/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/board-resolutions/*" element={<SimpleAdminDashboard />} />

              <Route path="/admin/documents" element={<SimpleAdminDashboard />} />
              <Route path="/admin/settings" element={<SimpleAdminDashboard />} />
              {/* Roles & RBAC routes */}
              <Route path="/admin/roles" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/catalog" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/assignments" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/matrix" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/audit" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/invite" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/assign" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/assignments/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/roles/*" element={<SimpleAdminDashboard />} />
              <Route path="/admin/users" element={<SimpleAdminDashboard />} />

              {/* Customer routes */}
              <Route path="/admin/customers" element={<SimpleAdminDashboard />} />
              <Route path="/admin/customers/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/customers/view/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/customers/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/customers/*" element={<SimpleAdminDashboard />} />
              <Route path="/admin/customer-360" element={<SimpleAdminDashboard />} />

              {/* Lead routes */}
              <Route path="/admin/leads" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/dashboard" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/list" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/leads" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/tasks" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/timeline" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/add" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/view/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/leads/*" element={<SimpleAdminDashboard />} />

              {/* Opportunity routes */}
              <Route path="/admin/opportunities" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/dashboard" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/list" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/opportunities" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/create" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/new" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/view/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/edit/:id" element={<SimpleAdminDashboard />} />
              <Route path="/admin/opportunities/*" element={<SimpleAdminDashboard />} />
              <Route path="/admin/products" element={<SimpleAdminDashboard />} />
              
              {/* Customer Self-Service Support & Invoices Portal routes */}
              <Route path="/portal" element={<CustomerPortal initialTab="tickets" />} />
              <Route path="/portal/tickets" element={<CustomerPortal initialTab="tickets" />} />
              <Route path="/portal/invoices" element={<CustomerPortal initialTab="invoices" />} />

              {/* Direct Phase 2 Unified Internal ITSM Triage Portal routes (Protected by Auth & RBAC) */}
              <Route path="/itsm" element={<ProtectedITSMRoute><AgentTriageDesk /></ProtectedITSMRoute>} />
              <Route path="/itsm/tickets" element={<ProtectedITSMRoute><AgentTriageDesk /></ProtectedITSMRoute>} />
              
              {/* Reporting & Analytics routes */}
              <Route path="/admin/reporting" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/hub" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/customers" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/leads" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/opportunities" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/subscriptions" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/quotes" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/invoices" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/hr" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/hr/attendance" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/hr/leave" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/hr/compensation" element={<SimpleAdminDashboard />} />
              <Route path="/admin/reporting/hr/performance" element={<SimpleAdminDashboard />} />
              
              {/* Employee Portal routes */}
              <Route path="/employee/login" element={<EmployeeLogin />} />
              <Route path="/employee/change-password" element={<ChangePassword />} />
              <Route path="/employee" element={<ProtectedEmployeeRoute><EmployeeLayout><EmployeeDashboard /></EmployeeLayout></ProtectedEmployeeRoute>} />
              <Route path="/employee/leaves" element={<ProtectedEmployeeRoute><EmployeeLayout><LeaveManagement /></EmployeeLayout></ProtectedEmployeeRoute>} />
              <Route path="/employee/attendance" element={<ProtectedEmployeeRoute><EmployeeLayout><AttendanceMarking /></EmployeeLayout></ProtectedEmployeeRoute>} />
              <Route path="/employee/profile" element={<ProtectedEmployeeRoute><EmployeeLayout><EmployeeProfile /></EmployeeLayout></ProtectedEmployeeRoute>} />
              <Route path="/employee/salary" element={<ProtectedEmployeeRoute><EmployeeLayout><EmployeeSalarySlips /></EmployeeLayout></ProtectedEmployeeRoute>} />
              <Route path="/employee/documents" element={<ProtectedEmployeeRoute><EmployeeLayout><EmployeeDocuments /></EmployeeLayout></ProtectedEmployeeRoute>} />
              <Route path="/employee/performance" element={<ProtectedEmployeeRoute><EmployeeLayout><EmployeePerformanceFeedback /></EmployeeLayout></ProtectedEmployeeRoute>} />
              <Route path="/employee/compensation" element={<ProtectedEmployeeRoute><EmployeeLayout><EmployeeCompensation /></EmployeeLayout></ProtectedEmployeeRoute>} />
              
              {/* Payment routes */}
              <Route path="/payment/:token" element={<CheckoutPage />} />
              <Route path="/payment/checkout/:requestId" element={<CheckoutPage />} />
              <Route path="/payment/success/:requestId" element={<PaymentSuccessPage />} />
              <Route path="/payment/status/:requestId" element={<PaymentPage />} />
              <Route path="/payment/success/:requestId" element={<PaymentPage />} />
              <Route path="/payment/failure/:requestId" element={<PaymentPage />} />
              
              {/* Catch all route - redirect to home */}
              <Route path="*" element={<HomePage />} />
            </Routes>
          </Suspense>
          </CompanyProvider>
        </ActionProgressProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default Router