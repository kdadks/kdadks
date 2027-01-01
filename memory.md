# Project Memory — KDADKS Website

> Auto-updated by AI agent after every implementation. Last updated: 2027-01-01 15:11 (Migrated KDADKS from dedicated Supabase project `npsptvuevwracyzzmktl` to shared project `lyywvmoxtlovvxknpkpw` under dedicated `kdadks` schema, separate unexposed `esign` schema, `kdadks-*` storage buckets, private + signed URLs, and fail-closed `raw_app_meta_data.apps` isolation.)

A comprehensive knowledge base for the KDADKS website codebase. This file serves as a single source of truth for project architecture, conventions, patterns, menu structures, and key implementation details.

---

## Mandatory Agent Workflow: Post-Implementation Testing & Test Suite Maintenance

Every AI agent working on the KDADKS codebase **MUST** adhere strictly to the following rules after completing any implementation task:

### 1. Mandatory Post-Implementation Verification Rule
After making any code changes, the agent **MUST**:
- Run TypeScript type checking (`npx tsc --noEmit`) and/or production build verification (`npm run build`) to ensure zero compilation or type errors exist.
- Refer to [`test.md`](file:///Users/prashant/Documents/Application%20directory/Kdadks/test.md) and execute high-level functional test steps covering all affected modules and dependent workflows.

### 2. Single Production Database — Strict Test Data Teardown Rule
Because the system connects to a single live production database:
- Any temporary test records created during automated or manual verification **MUST** use unambiguous test prefixes (e.g., `TEST_AGENT_Lead_<TIMESTAMP>`, `TEST_AGENT_CUST_<TIMESTAMP>`).
- **All test data MUST be 100% deleted/cleaned up immediately after test verification.**
- **NEVER** edit, update, or delete pre-existing production records created by actual users or system seeds.

### 3. Test Suite Maintenance Rule (`test.md` Update Mandate)
Whenever a code modification introduces new critical paths, adds new routes/components, alters existing business logic, or renders prior test cases obsolete:
- The agent **MUST review and update [`test.md`](file:///Users/prashant/Documents/Application%20directory/Kdadks/test.md)** to maintain comprehensive, up-to-date functional test coverage across the entire system.

---

## 1. Project Overview

**KDADKS Website** is a React 18 + TypeScript single-page application (SPA) with a multi-portal architecture:

- **Public Marketing Site** (`/`) — showcases four core brands (IT Wala, Ayuh Clinic, Nirchal, Raahirides) across IT consulting, healthcare, fashion, and travel.
- **Admin Dashboard** (`/admin/*`) — enterprise management system with CRM, Sales Pipeline, Billing & Revenue, HR & Operations, Service Desk Triage, Governance, Financial Reporting, and RBAC modules.
- **Customer Support & Invoices Portal** (`/portal/*`) — self-service portal for customers to submit tickets, track SLAs, complete multi-question CSAT surveys, review account invoices, and manage PBKDF2 credentials.
- **Internal ITSM Triage Portal** (`/itsm/*`) — direct, high-density triage workspace for support agents and staff with business hours SLA stopwatch countdowns, team notes, and CSAT breakdown.
- **Employee Portal** (`/employee/*`) — self-service portal for employees (profile, leaves, attendance, salary slips, document vault, performance feedback).
- **Payment Gateway Processing** (`/payment/*`) — Stripe/PayPal payment flows and checkout pages.

### Tech Stack

| Layer        | Technology                                    |
|-------------|-----------------------------------------------|
| Framework    | React 18 + TypeScript                         |
| Build        | Vite 7.1.6                                    |
| Styling      | Tailwind CSS 3.3.3                            |
| Icons        | Lucide React 0.263.1                          |
| Animations   | Framer Motion 10.16.4                         |
| Backend      | Supabase (PostgreSQL 15.8) shared project `lyywvmoxtlovvxknpkpw` — dedicated `kdadks` schema (Data API exposed), unexposed `esign` schema, isolated from ITwala (`public` schema) |
| Auth         | Shared Supabase `auth.users` with fail-closed `raw_app_meta_data.apps` isolation (`["kdadks"]` vs `["itwala"]`; missing/empty = denied) + Web Crypto PBKDF2 (Customers) via `simpleAuth.ts` & `customerAuthService.ts` |
| Storage      | `kdadks-*` prefixed buckets (`kdadks-admin-documents`, `kdadks-contract-attachments`, `kdadks-employee-documents`, `kdadks-esign-private`, `kdadks-invoices`, `kdadks-itsm-attachments` private + signed URLs; `kdadks-company-branding` public) |
| Deployment   | Netlify (CI/CD via GitHub Actions)            |
| Email        | Resend API + Microsoft 365 Exchange SMTP      |
| Payments     | Stripe + PayPal                               |
| CAPTCHA      | Google Cloud reCAPTCHA Enterprise             |
| Rich Text    | TinyMCE 8.3.1                                |
| PDF          | jspdf 4.0.0                                  |
| Forms        | react-hook-form 7.61.1                       |
| Tables      | xlsx-republish 0.20.3                       |
| Lint         | ESLint 9.39.2 with TypeScript plugin          |
| Routing      | React Router DOM 7.7.1                        |

### Multi-Country / Multi-Entity Support

The system supports multiple company entities and tax regimes:

- **India (IN/IND):** GSTIN, PAN, CIN, IFSC, 18% IGST default
- **Ireland (IE/IRL):** VAT Number, CRO Number, Tax ID, IBAN, SWIFT/BIC, 23% VAT default
- **United States (US/USA):** Federal Tax ID (EIN), Routing No, 0% tax default
- **UK/GB:** VAT Number, Tax ID, IBAN, SWIFT/BIC, 20% VAT
- **Germany (DE):** Umsatzsteuer-ID, 19% VAT
- **France (FR):** Numéro de TVA, 20% VAT
- **Spain (ES):** Número de IVA, 21% VAT
- **Italy (IT):** Partita IVA, 22% VAT
- **Netherlands (NL):** BTW-nummer, 21% VAT
- **Singapore (SG):** UEN, 7% GST
- **UAE (AE):** TRN, 5% VAT
- **Switzerland (CH):** 7.7% VAT
- **Generic fallback:** Tax Registration Number, SWIFT/BIC, 20% default

Key utility functions in `src/utils/taxUtils.ts`:
- `getTaxLabel(customer)` — returns "IGST" for India, "VAT" for others
- `getTaxRegistrationLabel(customer)` — country-specific tax field label
- `getCompanyTaxFields(countryId)` — returns tax fields array for PDF/forms
- `getCompanyBankingFields(countryId)` — returns banking fields array
- `getDefaultTaxRate(customer)` — country-specific default tax rate
- `validateTaxRegistration(taxNumber, customer)` — validates tax IDs per country
- `isGSTCountry(country)` — boolean check for India

---

## 2. Core Architecture & Folder Structure

### Entry Point & Layout

- `src/main.tsx` — mounts `<App />` into `#root`
- `src/App.tsx` — wraps application with `<CompanyProvider>` and `<RouterProvider>`
- `src/components/Router.tsx` — BrowserRouter with all routes across Admin, Customer Portal, ITSM Triage, Employee Portal, Payment Flows, and Public Marketing site.

### Admin Dashboard Shell & Navigation Options

`src/components/admin/SimpleAdminDashboard.tsx` is the central admin shell:
- **Responsive Navigation Architecture (Multi-Resolution Support):**
  - **Mobile & Tablet (< 1024px / `< lg`):** Off-canvas slide-over drawer (`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-gray-900 shadow-2xl transition-transform duration-300`) with semi-transparent backdrop overlay (`fixed inset-0 bg-gray-900/50 backdrop-blur-xs z-40 lg:hidden`). Includes top brand header with dedicated `X` close button, automatic drawer dismissal on route changes (`location.pathname`), body scroll locking (`document.body.style.overflow = 'hidden'`) while open, and `Escape` key listener.
  - **Desktop & Ultrawide (>= 1024px / `lg:flex`):** Persistent, collapsible sidebar (`w-64` expanded, `w-20` collapsed) with bottom collapse/expand toggle button.
  - **Shared Nav & Footer Renderers:** `renderSidebarNav(isMobile)` and `renderSidebarFooter(isMobile)` cleanly render all 11 navigation sections and user footer controls across both drawer and desktop sidebar with zero code duplication.
- **Responsive Top Header:**
  - Sticky header (`sticky top-0 z-30 bg-white border-b border-gray-200 min-h-16 py-2 px-3 sm:px-6`) with mobile hamburger button (`lg:hidden`).
  - View title dynamically truncates on narrow viewports (`min-w-0 flex-1 truncate font-semibold text-gray-900 text-base sm:text-xl`).
  - Flexible `CompanySelector`: handles narrow screens via `truncate`, `min-w-0`, and responsive hiding of the "Default" badge (`hidden sm:inline-flex`) to avoid pushing header controls off-screen.
- **Main Viewport & Layout Scaling:**
  - Main container uses `flex-1 min-w-0 flex flex-col min-h-screen bg-gray-100` and `<main className="p-3 sm:p-4 md:p-6 flex-1 min-w-0 overflow-y-auto">`, strictly containing child elements and preventing horizontal viewport wobble.
  - Dashboard Overview KPIs: Responsive grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6`).
  - Dashboard Quick Actions: Multi-column responsive grid (`grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-8 gap-3 sm:gap-4`).
- **Module-Level Responsiveness Across Admin Features:**
  - **Horizontal Table Scrolling:** Wrapped data tables in isolated `overflow-x-auto` containers with clean styling across `QuoteManagement`, `ContractManagement`, `InvoiceManagement`, `EmploymentDocuments` (employees, salary slips, documents), `LeaveManagement` (applications, balances), `AttendanceManagement` (holidays, records), and `TDSReport`.
  - **Responsive Tab Navigation:** Configured horizontal scrolling tabs (`overflow-x-auto scrollbar-none py-1`) across `InvoiceManagement`, `PaymentManagement`, `QuoteManagement`, `ContractManagement`, `LeaveManagement`, `AttendanceManagement`, `EmploymentDocuments`.
  - **Responsive Action Bars & Filters:** Converted top headers, filter bars, and action buttons to `flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 flex-wrap` across `Announcements`, `RateCardManagement`, `InvoiceSettings`, `CreateInvoice`, `EditInvoice`, `PaymentManagement`, etc.
- **Sidebar navigation with 11 collapsible sections:**
  1. **Sales** (`openSections.sales`): Leads, Opportunities, Quotes, Contracts
  2. **Customers** (`openSections.customers`): Customers, Customer 360 Hub
  3. **Catalog & Pricing** (`openSections.catalog`): Products, Rate Cards
  4. **Billing & Revenue** (`openSections.billing`): Subscriptions, Invoices, Payments
  5. **Finance** (`openSections.finance`): Finance Reports, GST Return (GSTR-3B) (India), VAT Return (VAT 3) (Ireland), Income, Expenses
  6. **HR & Operations** (`openSections.hr`): Employees & Docs, Attendance, Leave Management, Compensation, Reviews & Feedback, Settlement, TDS Report, Policies & SOPs
  7. **Service Desk** (`openSections.servicedesk`): Support Triage Desk
  8. **Communication** (`openSections.communication`): Announcements
  9. **Governance** (`openSections.governance`): Board Resolutions, Document Library (`/admin/documents`)
  10. **Reporting & Analytics** (`openSections.reporting`): Reporting Hub, Customer Reporting, Lead Reporting, Opportunity Reporting, Subscription Reporting, Quote Reporting, Invoice Reporting, HR Reporting (Attendance, Leave, Compensation, Reviews)
  11. **Settings / Configuration** (`openSections.configuration`): Settings, Roles & Permissions
- `pathToView` record maps URL paths to `ActiveView` type (40+ views)
- `renderMainContent()` switch statement renders the appropriate component per view
- Auth check via `simpleAuth.isAuthenticated()` — redirects to `/admin/login` if not authenticated
- Shows "Database Not Configured" screen if `isSupabaseConfigured` is false
- Dashboard shows stats cards (invoices, quotes, contracts, employees, payments, salary slips, documents, settlements)
- `useConfirmDialog()` hook for confirmation dialogs
- `CompanySelector` component for multi-entity switching in the header

### Complete Application Routing Table

| Route Pattern                  | Component/View           | Access Protection | Description |
|-------------------------------|--------------------------|-------------------|-------------|
| `/`                           | `HomePage`               | Public            | Main landing page showcasing 4 brand verticals |
| `/privacy`                    | `PrivacyPolicy`          | Public            | Privacy Policy |
| `/terms`                      | `TermsConditions`        | Public            | Terms & Conditions |
| `/shipping`                   | `ShippingPolicy`         | Public            | Shipping & Delivery Policy |
| `/refund`                     | `CancellationRefund`     | Public            | Cancellation & Refund Policy |
| `/team`                       | `Team`                   | Public            | Company leadership & team directory |
| `/support`                    | `CustomerSupport`        | Public            | Customer support contact page |
| `/service-inquiry`            | `ServiceInquiry`         | Public            | Service inquiry form |
| `/consultation`               | `BookConsultation`       | Public            | Schedule business consultation |
| `/partnership`                | `Partnership`            | Public            | Partnership opportunities |
| `/portal`                     | `CustomerPortal`         | Customer Gate     | Customer Self-Service Portal landing |
| `/portal/tickets`             | `CustomerPortal`         | Customer Gate     | Customer ticket management & CSAT surveys |
| `/portal/invoices`            | `CustomerPortal`         | Customer Gate     | Customer account invoice viewer & statements |
| `/itsm` / `/itsm/tickets`     | `AgentTriageDesk`        | Protected (`itsm_tickets` RBAC) | Direct ITSM Support Desk Agent Triage workspace |
| `/admin/login`                | `AdminLogin_Fresh`       | Admin             | Admin authentication login screen |
| `/admin`                      | `SimpleAdminDashboard`   | Admin Auth        | Dashboard overview |
| `/admin/invoices`             | `InvoiceManagement`      | Admin Auth        | Invoice management & payment tracking |
| `/admin/quotes`               | `QuoteManagement`        | Admin Auth        | Quote management & PDF generator |
| `/admin/quotes/dashboard`     | `QuoteManagement`        | Admin Auth        | Quote dashboard tab |
| `/admin/quotes/list`          | `QuoteManagement`        | Admin Auth        | Quotations list tab |
| `/admin/quotes/create`        | `QuoteManagement`        | Admin Auth        | Create new quotation view / modal |
| `/admin/quotes/view/:id`      | `QuoteManagement`        | Admin Auth        | View quotation preview modal |
| `/admin/quotes/edit/:id`      | `QuoteManagement`        | Admin Auth        | Edit quotation form modal |
| `/admin/contracts`            | `ContractManagement`     | Admin Auth        | Contract management & legal templates |
| `/admin/contracts/dashboard`  | `ContractManagement`     | Admin Auth        | Contract dashboard tab |
| `/admin/contracts/list`       | `ContractManagement`     | Admin Auth        | Contracts list tab |
| `/admin/contracts/templates`  | `ContractManagement`     | Admin Auth        | Contract templates management tab |
| `/admin/contracts/create`     | `ContractManagement`     | Admin Auth        | Create contract modal |
| `/admin/contracts/view/:id`   | `ContractManagement`     | Admin Auth        | View contract modal & audit trail |
| `/admin/contracts/edit/:id`   | `ContractManagement`     | Admin Auth        | Edit contract modal |
| `/admin/customers`            | `CustomerManagement`     | Admin Auth        | Customer management & contacts |
| `/admin/customers/create`     | `CustomerManagement`     | Admin Auth        | Create new customer modal |
| `/admin/customers/view/:id`   | `CustomerManagement`     | Admin Auth        | View customer details modal |
| `/admin/customers/edit/:id`   | `CustomerManagement`     | Admin Auth        | Edit customer details modal |
| `/admin/customer-360`         | `Customer360Hub`         | Admin Auth        | Customer 360 Hub & B2B org chart |
| `/admin/leads`                | `LeadManagement`         | Admin Auth        | CRM Lead management & follow-up tasks |
| `/admin/leads/dashboard`      | `LeadManagement`         | Admin Auth        | Leads dashboard overview tab |
| `/admin/leads/list`           | `LeadManagement`         | Admin Auth        | All leads directory list tab |
| `/admin/leads/tasks`          | `LeadManagement`         | Admin Auth        | Lead follow-up tasks management tab |
| `/admin/leads/timeline`       | `LeadManagement`         | Admin Auth        | Lead alerts & activity timeline tab |
| `/admin/leads/create`         | `LeadManagement`         | Admin Auth        | Quick create lead tab / modal |
| `/admin/leads/view/:id`       | `LeadManagement`         | Admin Auth        | View lead details modal |
| `/admin/leads/edit/:id`       | `LeadManagement`         | Admin Auth        | Edit lead details modal |
| `/admin/opportunities`        | `OpportunityManagement`  | Admin Auth        | CRM Opportunity sales pipeline |
| `/admin/opportunities/dashboard` | `OpportunityManagement`| Admin Auth       | Opportunity pipeline dashboard tab |
| `/admin/opportunities/list`   | `OpportunityManagement`  | Admin Auth        | All opportunities directory list tab |
| `/admin/opportunities/create` | `OpportunityManagement`  | Admin Auth        | Create opportunity tab / modal |
| `/admin/opportunities/view/:id`| `OpportunityManagement` | Admin Auth        | View opportunity details modal |
| `/admin/opportunities/edit/:id`| `OpportunityManagement` | Admin Auth        | Edit opportunity details modal |
| `/admin/products`             | `ProductManagement`      | Admin Auth        | Product & service catalog |
| `/admin/rate-cards`           | `RateCardManagement`     | Admin Auth        | Rate cards & billable hourly rates |
| `/admin/payments`             | `PaymentManagement`      | Admin Auth        | Payment management & gateway reconciliation |
| `/admin/subscriptions`        | `SubscriptionManagement` | Admin Auth        | Subscription management & auto-invoicing |
| `/admin/subscriptions/plans`  | `SubscriptionManagement` | Admin Auth        | Subscription plans directory tab |
| `/admin/subscriptions/plans/create` | `SubscriptionManagement` | Admin Auth  | Create subscription plan modal route |
| `/admin/subscriptions/plans/edit/:id` | `SubscriptionManagement` | Admin Auth | Edit subscription plan modal route |
| `/admin/subscriptions/subscriptions` | `SubscriptionManagement` | Admin Auth | Customer subscriptions directory tab |
| `/admin/subscriptions/list`   | `SubscriptionManagement` | Admin Auth        | Alias for customer subscriptions tab |
| `/admin/subscriptions/create` | `SubscriptionManagement` | Admin Auth        | Create customer subscription modal route |
| `/admin/subscriptions/edit/:id` | `SubscriptionManagement` | Admin Auth      | Edit customer subscription modal route |
| `/admin/board-resolutions`    | `BoardResolutionManagement`| Admin Auth      | Board resolution management list |
| `/admin/board-resolutions/create` | `BoardResolutionManagement`| Admin Auth  | Create new board resolution form |
| `/admin/board-resolutions/edit/:id` | `BoardResolutionManagement`| Admin Auth | Edit existing board resolution form |
| `/admin/documents`            | `DocumentLibrary`        | Admin Auth        | Document Library, Supabase storage uploads, bulk downloads, and email ingestion |
| `/admin/announcements`        | `Announcements`          | Admin Auth        | Internal announcements |
| `/admin/expenses`             | `ExpenseManagement`      | Admin Auth        | Expense management list |
| `/admin/expenses/create`      | `ExpenseManagement`      | Admin Auth        | Create new expense entry modal |
| `/admin/expenses/edit/:id`    | `ExpenseManagement`      | Admin Auth        | Edit existing expense entry modal |
| `/admin/vendors`              | `ExpenseManagement`      | Admin Auth        | Vendor directory list tab |
| `/admin/vendors/create`       | `ExpenseManagement`      | Admin Auth        | Create new vendor modal |
| `/admin/vendors/edit/:id`     | `ExpenseManagement`      | Admin Auth        | Edit existing vendor modal |
| `/admin/income`               | `IncomeManagement`       | Admin Auth        | Non-invoice income recording list |
| `/admin/income/create`        | `IncomeManagement`       | Admin Auth        | Create new income entry modal |
| `/admin/income/edit/:id`      | `IncomeManagement`       | Admin Auth        | Edit existing income entry modal |
| `/admin/finance`              | `FinanceManagement`      | Admin Auth        | Finance reports & P&L health |
| `/admin/finance/gst` / `/admin/gst` | `FinanceManagement` (`gst`) | Admin Auth  | Form GSTR-3B Indian statutory GST return |
| `/admin/finance/vat` / `/admin/vat` | `FinanceManagement` (`vat`) | Admin Auth  | Form VAT 3 Irish statutory VAT return |
| `/admin/settings`             | `InvoiceSettings`        | Admin Auth        | Organization & invoice settings |
| `/admin/roles`                | `RoleManagement`         | Admin Auth        | RBAC Roles, User assignments & audit logs |
| `/admin/roles/catalog`        | `RoleManagement`         | Admin Auth        | Roles catalog list tab |
| `/admin/roles/assignments`    | `RoleManagement`         | Admin Auth        | User role assignments tab |
| `/admin/roles/matrix`         | `RoleManagement`         | Admin Auth        | RBAC permission matrix grid tab |
| `/admin/roles/audit`          | `RoleManagement`         | Admin Auth        | RBAC audit activity log tab |
| `/admin/roles/create`         | `RoleManagement`         | Admin Auth        | Create new custom role modal |
| `/admin/roles/edit/:id`       | `RoleManagement`         | Admin Auth        | Edit custom role modal |
| `/admin/roles/invite`         | `RoleManagement`         | Admin Auth        | Invite user & assign role modal |
| `/admin/roles/assign`         | `RoleManagement`         | Admin Auth        | Assign user role modal |
| `/admin/roles/assignments/edit/:id` | `RoleManagement`   | Admin Auth        | Update user role assignment modal |
| `/admin/users`                | `RoleManagement`         | Admin Auth        | Users alias for RBAC role management |
| `/admin/hr/employees`         | `EmploymentDocuments`    | Admin Auth        | Employee directory list tab |
| `/admin/hr/employees/salary-slips` | `EmploymentDocuments` | Admin Auth       | Employee salary slips tab |
| `/admin/hr/employees/documents` | `EmploymentDocuments`   | Admin Auth        | Employee documents tab |
| `/admin/hr/employees/create`  | `EmploymentDocuments`    | Admin Auth        | Add new employee form |
| `/admin/hr/employees/edit/:id`| `EmploymentDocuments`    | Admin Auth        | Edit employee form |
| `/admin/hr/leave` / `/admin/hr/leave/applications` | `LeaveManagement` (HR) | Admin Auth | HR leave applications tab |
| `/admin/hr/leave/balances`    | `LeaveManagement` (HR)   | Admin Auth        | Employee leave balances tab |
| `/admin/hr/leave/allocate`    | `LeaveManagement` (HR)   | Admin Auth        | Allocate leaves tab |
| `/admin/hr/attendance` / `/admin/hr/attendance/calendar` | `AttendanceManagement` (HR)| Admin Auth | Company holiday calendar tab |
| `/admin/hr/attendance/records`| `AttendanceManagement` (HR)| Admin Auth      | View daily punch records tab |
| `/admin/hr/attendance/summary`| `AttendanceManagement` (HR)| Admin Auth      | Monthly attendance summary tab |
| `/admin/hr/settlement`        | `FullFinalSettlement`    | Admin Auth        | Exiting employee full & final settlement list |
| `/admin/hr/settlement/create` | `FullFinalSettlement`    | Admin Auth        | Create exit settlement form |
| `/admin/hr/tds-report`        | `TDSReport`              | Admin Auth        | Employee TDS report & Form 16 / 24Q |
| `/admin/hr/performance`       | `PerformanceFeedback`    | Admin Auth        | Employee performance reviews & feedback list |
| `/admin/hr/performance/create`| `PerformanceFeedback`    | Admin Auth        | Create new performance review modal |
| `/admin/hr/performance/edit/:id` | `PerformanceFeedback` | Admin Auth        | Edit performance review modal |
| `/admin/hr/compensation` / `/admin/hr/compensation/details` | `CompensationManagement` | Admin Auth | Salary structure list tab |
| `/admin/hr/compensation/increments` | `CompensationManagement` | Admin Auth   | Salary increments tab |
| `/admin/hr/compensation/bonuses` | `CompensationManagement` | Admin Auth      | Employee bonuses tab |
| `/admin/hr/policies`          | `PolicyManagement`       | Admin Auth        | HR Policy & SOP management list |
| `/admin/hr/policies/create`   | `PolicyManagement`       | Admin Auth        | Create & define policy / SOP editor modal |
| `/admin/hr/policies/edit/:id` | `PolicyManagement`       | Admin Auth        | Edit policy / SOP editor modal |
| `/admin/itsm/tickets`         | `AgentTriageDesk`        | Admin Auth        | Support Triage Desk embedded in Admin |
| `/admin/reporting/*`          | Various Reporting Views  | Admin Auth        | Reporting hub across business verticals |
| `/employee/login`             | `EmployeeLogin`          | Employee          | Employee portal sign-in |
| `/employee/change-password`   | `ChangePassword`         | Employee          | Password change form |
| `/employee`                   | `EmployeeDashboard`      | Employee Auth   | Employee portal dashboard |
| `/employee/leaves`            | `LeaveManagement`        | Employee Auth   | Employee leave application & balance |
| `/employee/attendance`        | `AttendanceMarking`      | Employee Auth   | Employee daily attendance marking |
| `/employee/profile`           | `EmployeeProfile`        | Employee Auth   | Employee profile details |
| `/employee/salary`            | `EmployeeSalarySlips`    | Employee Auth   | View & download salary slips |
| `/employee/documents`         | `EmployeeDocuments`      | Employee Auth   | View & download personal employee documents |
| `/employee/performance`       | `EmployeePerformanceFeedback`| Employee Auth | View performance reviews |
| `/employee/compensation`      | `EmployeeCompensation`   | Employee Auth   | View compensation breakdown & increments |
| `/payment/:token`             | `CheckoutPage`           | Public            | Secure invoice payment checkout |
| `/payment/checkout/:requestId`| `CheckoutPage`           | Public            | Stripe/PayPal payment checkout |
| `/payment/success/:requestId` | `PaymentSuccessPage`     | Public            | Payment confirmation screen |
| `/payment/status/:requestId`  | `PaymentPage`            | Public            | Payment status checking screen |

### State Management Pattern

The app uses React Context + hooks (no Redux):

- **CompanyContext** (`src/contexts/CompanyContext.tsx`) — provides `companies[]`, `selectedCompany`, `selectCompany()`, `refreshCompanies()`. Listens to Supabase Auth state changes (`onAuthStateChange`) to load companies post-login, restores selected company from `localStorage` (`kdadks_selected_company_id`), and defaults to the default entity (`is_default: true`). Every admin component reads `selectedCompany` to filter data by entity.
  - `entityId = selectedCompany?.id ?? null`
  - Entity filter: `{ company_settings_id: selectedCompany?.id }`
  - Shared value sentinel: `'__shared__'` (used in `LeadManagement.tsx` and `OpportunityManagement.tsx` to represent "All Entities")
- **ToastProvider** (`src/components/ui/ToastProvider.tsx`) — provides `showSuccess`, `showError`, `showWarning`, `showInfo` via `useToast()`
- **ActionProgressContext** (`src/contexts/ActionProgressContext.tsx`) — provides `startAction(label)` and `endAction()` via `useActionProgress()` to display global progress pill overlays during long-running confirmed async operations across Admin, CRM, and HR components.
- **useConfirmDialog** (`src/hooks/useConfirmDialog.ts`) — provides `confirm()` function and `dialogProps` for `ConfirmDialog` component
- **AuthContext** (`src/contexts/AuthContext.tsx`)

### Component Patterns

**Tab-based navigation** (used in InvoiceManagement, QuoteManagement, LeadManagement, OpportunityManagement, PolicyManagement, RoleManagement):
```tsx
const [activeTab, setActiveTab] = useState<'dashboard' | 'invoices' | 'customers'>('dashboard');
```

**Modal pattern with mode switching:**
```tsx
const [showModal, setShowModal] = useState(false);
const [modalMode, setModalMode] = useState<'view' | 'edit' | 'add'>('view');
```

**Dedicated Subroute Synchronization Pattern:**
To support deep linking, direct URL access, and browser forward/back buttons for modals, create/edit views, and tabs across Admin & HR modules:
1. `Router.tsx` defines top-level and nested wildcard catch-all routes:
   - `/admin/expenses/*`, `/admin/vendors/*`, `/admin/income/*`, `/admin/board-resolutions/*`
   - `/admin/hr/employees/*`, `/admin/hr/attendance/*`, `/admin/hr/leave/*`, `/admin/hr/settlement/*`, `/admin/hr/performance/*`, `/admin/hr/compensation/*`, `/admin/hr/policies/*`
2. `SimpleAdminDashboard.tsx` matches routes via `getActiveView(pathname)` with subroute prefix matching (e.g. `pathname.startsWith('/admin/expenses')` returns `'expenses'`).
3. Each module component imports `useNavigate` and `useLocation` from `react-router-dom`:
   - Listens to `location.pathname` changes via `useEffect` to activate the corresponding tab, open the create modal/view, or load the entity by ID for edit.
   - User actions (tab clicks, "New" buttons, edit table actions) call `navigate(...)` instead of solely toggling local state.
   - Closing modals, cancel buttons, and save callbacks check if the URL contains `/create` or `/edit/` and smoothly navigate back to the module root.

**Entity Reporting Currency Rule (Irish vs Indian Entities):**
- In `ExpenseManagement.tsx`, INR reporting currency and exchange rate conversion fields are only required and displayed when the active entity's reporting currency is INR and the expense was transacted in a foreign currency (`isIndianEntity && formData.original_currency_code !== 'INR'`).
- For Irish entities (`EUR`), native transactions do not display or force an "INR Values (Reporting Currency)" conversion block, preventing erroneous EUR to INR auto-conversion.

**Pagination and filtering:**
```tsx
const [currentPage, setCurrentPage] = useState(1);
const [totalPages, setTotalPages] = useState(1);
const [filters, setFilters] = useState<FilterType>({});
```

---

## 3. Codebase Structure

```
src/
├── api/                          # API route handlers (webhooks.ts)
├── components/
│   ├── admin/                    # Admin dashboard components
│   │   ├── SimpleAdminDashboard.tsx   # Main admin shell (2100+ lines)
│   │   ├── AdminLogin.tsx / AdminLogin_Fresh.tsx
│   │   ├── Announcements.tsx
│   │   ├── CompensationManagement.tsx
│   │   ├── DatabaseTest.tsx
│   │   ├── ExpenseManagement.tsx
│   │   ├── FinanceManagement.tsx
│   │   ├── IncomeManagement.tsx
│   │   ├── InvoiceSettings.tsx
│   │   ├── PDFBrandingManager.tsx
│   │   ├── PerformanceFeedback.tsx
│   │   ├── RateCardManagement.tsx
│   │   ├── SalaryRateAnalyzer.tsx
│   │   ├── SubscriptionManagement.tsx
│   │   ├── roles/                # Role-Based Access Control (RBAC) UI
│   │   │   ├── RoleManagement.tsx       # RBAC Shell (Roles, Users, Matrix, Audit Log)
│   │   │   ├── RoleListTab.tsx          # Role catalog & capability progress bars
│   │   │   ├── RoleModal.tsx            # Role creation/edit modal with permission matrix
│   │   │   ├── UserAssignmentsTab.tsx   # User-to-role assignment table
│   │   │   ├── UserAssignmentModal.tsx  # User assignment modal & Supabase Auth invite form
│   │   │   ├── RoleAccessMatrixTab.tsx  # Comparative permissions matrix table
│   │   │   └── RoleAuditLogTab.tsx      # RBAC audit trail timeline
│   │   └── reporting/            # Reporting & analytics dashboards
│   │       ├── ReportingHub.tsx         # Unified reporting landing page
│   │       ├── ReportingCard.tsx        # Reusable stat card with trend indicator
│   │       ├── SimpleBarChart.tsx       # Reusable bar chart component
│   │       ├── DateRangeFilter.tsx      # Date range picker component
│   │       ├── ExportButton.tsx         # CSV export component
│   │       ├── CustomerReporting.tsx
│   │       ├── LeadReporting.tsx
│   │       ├── OpportunityReporting.tsx
│   │       ├── QuoteReporting.tsx
│   │       ├── InvoiceReporting.tsx
│   │       ├── SubscriptionReporting.tsx
│   │       ├── HRAttendanceReporting.tsx
│   │       ├── HRLeaveReporting.tsx
│   │       ├── HRCompensationReporting.tsx
│   │       └── HRPerformanceReporting.tsx
│   ├── boardResolution/
│   │   └── BoardResolutionManagement.tsx
│   ├── contract/
│   │   ├── ContractManagement.tsx
│   │   ├── ContractTemplateManagement.tsx
│   │   ├── CreateContractModal.tsx
│   │   ├── EditContractModal.tsx
│   │   ├── EditTemplateModal.tsx
│   │   ├── StatusUpdateModal.tsx
│   │   └── ViewContractModal.tsx
│   ├── customer/
│   │   ├── CustomerManagement.tsx
│   │   ├── CustomerContactModal.tsx
│   │   ├── Customer360Hub.tsx            # Customer 360 operational dashboard
│   │   ├── CustomerHierarchyPanel.tsx    # B2B company org chart panel
│   │   └── ContactNetworkPanel.tsx       # Cross-company contact network panel
│   ├── employee/                # Employee portal components
│   │   ├── EmployeeLayout.tsx
│   │   ├── EmployeeDashboard.tsx
│   │   ├── EmployeeLogin.tsx
│   │   ├── LeaveManagement.tsx
│   │   ├── AttendanceMarking.tsx
│   │   ├── EmployeeProfile.tsx
│   │   ├── EmployeeSalarySlips.tsx
│   │   ├── EmployeeDocuments.tsx
│   │   ├── EmployeePerformanceFeedback.tsx
│   │   ├── EmployeeCompensation.tsx
│   │   ├── ChangePassword.tsx
│   │   ├── PasswordExpiryReminder.tsx
│   │   └── ProtectedEmployeeRoute.tsx
│   ├── hr/                      # HR management components
│   │   ├── AttendanceManagement.tsx
│   │   ├── EmployeeNotes.tsx
│   │   ├── EmployeeDocumentManager.tsx # Full employee document upload, verification & replacement manager
│   │   ├── EmploymentDocuments.tsx
│   │   ├── FullFinalSettlement.tsx
│   │   ├── InternConversionWorkflow.tsx
│   │   ├── RehireWorkflow.tsx
│   │   ├── LeaveManagement.tsx
│   │   ├── PolicyManagement.tsx        # HR Policy & SOP management component
│   │   └── TDSReport.tsx
│   ├── invoice/
│   │   ├── InvoiceManagement.tsx   # Core invoicing engine
│   │   ├── CreateInvoice.tsx
│   │   └── EditInvoice.tsx
│   ├── itsm/                    # Service Desk / ITSM Support Subsystem
│   │   ├── CustomerPortal.tsx           # Customer self-service portal (/portal)
│   │   ├── CustomerResetPasswordModal.tsx # Customer 24h password reset modal
│   │   ├── AgentTriageDesk.tsx          # High-density agent triage desk (/itsm & /admin/itsm/tickets)
│   │   ├── ITSMAgentLogin.tsx           # Agent sign-in page
│   │   ├── ITSMAgentResetPasswordModal.tsx # Agent forgot password modal
│   │   ├── TicketDetailModal.tsx        # Ticket details workspace & CSAT survey breakdown
│   │   ├── CSATModal.tsx                # Interactive 5-question customer survey modal
│   │   └── ProtectedITSMRoute.tsx       # Auth & RBAC route protection wrapper
│   ├── lead/                    # CRM pipeline components
│   │   ├── LeadManagement.tsx
│   │   └── OpportunityManagement.tsx
│   ├── payment/
│   │   ├── CheckoutPage.tsx
│   │   ├── PaymentGatewaySettings.tsx
│   │   ├── PaymentManagement.tsx
│   │   ├── PaymentPage.tsx
│   │   └── PaymentSuccessPage.tsx
│   ├── product/
│   │   └── ProductManagement.tsx
│   ├── quote/
│   │   ├── QuoteManagement.tsx    # Core quoting component
│   │   ├── CreateQuote.tsx
│   │   └── QuoteRateCardSelector.tsx
│   ├── settings/
│   │   └── OrganizationSettings.tsx
│   ├── shared/
│   │   ├── Toast.tsx
│   │   └── DocumentPreviewModal.tsx
│   ├── ui/                      # Reusable UI components
│   │   ├── CompanySelector.tsx
│   │   ├── ConfirmDialog.tsx
│   │   ├── CurrencyDisplay.tsx
│   │   ├── ExchangeRateDebugger.tsx
│   │   ├── ExchangeRateDisplay.tsx
│   │   ├── ReCaptcha.tsx
│   │   ├── ReCaptchaEnterprise.tsx
│   │   ├── RichTextEditor.tsx
│   │   ├── Toast.tsx
│   │   └── ToastProvider.tsx
│   ├── public pages/            # Marketing site components (Header, Hero, About, Services, etc.)
│   ├── Router.tsx               # Main application router
│   └── App.tsx                  # Root component
├── contexts/
│   ├── ActionProgressContext.tsx
│   ├── AuthContext.tsx
│   └── CompanyContext.tsx
├── services/                    # Centralized data access layer
│   ├── invoiceService.ts        # Invoices, customers, products, company settings
│   ├── quoteService.ts          # Quotes & quote settings
│   ├── paymentService.ts        # Payments & gateways
│   ├── leadService.ts           # Lead CRUD & stats
│   ├── opportunityService.ts    # Opportunity CRUD & conversions
│   ├── leadActivityService.ts   # Lead/Opportunity activity timeline
│   ├── leadFollowUpService.ts   # Follow-up task CRUD, alerts & stale lead detection
│   ├── contractService.ts       # Contract management
│   ├── employeeService.ts       # Employee CRUD & profile management
│   ├── employeeDocumentService.ts# Storage bucket upload, replacement, download & verification status
│   ├── customerAuthService.ts   # Web Crypto PBKDF2 customer authentication & password reset
│   ├── itsmTicketService.ts     # Support ticket CRUD, queue filters, & metrics
│   ├── itsmSlaService.ts        # Business hours (Mon-Fri 09-18) SLA stopwatch engine
│   ├── itsmAttachmentService.ts # ITSM file attachment upload & metadata
│   ├── itsmCsatService.ts       # CSAT survey feedback submission (5 questions)
│   ├── customer360Service.ts    # Customer 360 metrics & parallel data fetching
│   ├── customerHierarchyService.ts# B2B company relationships & contact network cross-links
│   ├── policyService.ts         # HR Policy & SOP CRUD, jurisdiction templates, & acknowledgments
│   ├── roleService.ts           # RBAC role CRUD, Supabase auth user provisioning, & audit logging
│   ├── subscriptionService.ts   # Subscriptions & auto-invoice generation
│   ├── rateCardService.ts       # Rate cards
│   ├── compensationService.ts   # Employee compensation
│   ├── attendanceService.ts     # Attendance marking & records
│   ├── leaveService.ts          # Leave requests & balances
│   ├── expenseService.ts        # Expense management
│   ├── financeService.ts        # Financial reports & health analysis
│   ├── incomeService.ts         # Non-invoice income
│   ├── emailService.ts          # Resend API transactional emails
│   ├── backupEmailService.ts    # Backup SMTP email provider
│   ├── fallbackEmailService.ts  # Fallback email service
│   ├── auditLogService.ts       # Audit logging
│   ├── boardResolutionService.ts# Board resolutions
│   ├── documentService.ts       # Document management
│   ├── employeeNotesService.ts
│   ├── employeeAuthService.ts
│   ├── paymentProviders.ts      # Stripe/PayPal providers
│   ├── paymentStatusService.ts  # Payment status tracking
│   ├── pdfBrandingService.ts    # PDF branding banners
│   ├── performanceFeedbackService.ts
│   ├── settlementService.ts     # Full & final settlement
│   ├── supabaseService.ts       # Supabase client helpers
│   ├── salaryService.ts         # Salary calculation
│   ├── salaryStructureService.ts
│   ├── tdsReportService.ts      # TDS report calculation
│   └── exchangeRateService.ts   # Currency exchange rates
├── types/                        # TypeScript type definitions
│   ├── invoice.ts
│   ├── lead.ts
│   ├── quote.ts
│   ├── contract.ts
│   ├── employee.ts              # Employee & EmployeeDocument types
│   ├── payroll.ts
│   ├── payment.ts
│   ├── admin.ts
│   ├── announcement.ts
│   ├── policy.ts                # HR Policy & SOP domain types
│   ├── itsm.ts                  # Support ticket, comment, SLA & CSAT types
│   ├── role.ts                  # RBAC role, permission, module & audit types
│   ├── customer360.ts           # Customer 360 KPI & timeline types
│   ├── customerHierarchy.ts     # B2B company hierarchy & contact link types
│   └── auth.ts
├── utils/                        # Utility functions
│   ├── taxUtils.ts              # Multi-country tax & banking fields (540+ lines)
│   ├── currencyConverter.ts     # Multi-currency formatting & live conversion
│   ├── leadEntityUtils.ts       # Entity prefixing & validation
│   ├── customerCodeUtils.ts     # Auto-generated customer code formatting
│   ├── simpleAuth.ts            # Admin Auth wrapper
│   ├── supabaseErrorHandler.ts  # Error handling
│   ├── indianTaxCalculator.ts   # Indian tax math
│   ├── payrollCalculator.ts     # Payroll math
│   ├── salaryCalculator.ts      # Salary breakdown math
│   ├── seo.ts                   # Meta tag helper
│   ├── adminPermissions.ts      # Permission validation & entity boundary checks
│   ├── boardResolutionPDFGenerator.ts
│   ├── contractPDFGenerator.ts
│   ├── employmentDocumentTemplates.ts # Prefilled employment contract templates
│   ├── internDocumentTemplates.ts
│   ├── policyPDFGenerator.ts    # Branded HR Policy & SOP PDF exporter
│   ├── pdfBrandingUtils.ts
│   └── salarySlipPDFGenerator.ts
├── data/
│   ├── indianContractTemplates.ts
│   ├── irishContractTemplates.ts
│   └── jurisdictionPolicyTemplates.ts # Prefilled policies for IN, IE, US, GB, AE, SG
└── vite-env.d.ts
```

### Supporting Directories

```
.kilo/                          # Kilo agent configuration
├── .gitignore
├── package.json                # @kilocode/plugin dependency
├── package-lock.json
└── plans/                      # Planning documents

.github/
├── copilot-instructions.md     # GitHub Copilot agent instructions
├── instructions/
│   └── mermaid.instructions.md # Mermaid diagram workflow
└── workflows/
    └── deploy.yml              # CI/CD deployment

docs/                           # Project documentation (70+ files)
├── docs/README.md
├── docs/INVOICE_SYSTEM_SETUP.md
├── docs/INTEGRATION_GUIDE.md
├── docs/PROJECT_STRUCTURE_GUIDE.md
├── docs/External-api-mcp-server-plan.md
├── docs/*.md                   # Feature guides, setup guides, status reports

database/
├── migrations/                 # Supabase SQL migrations (40+ files)
└── (schema.sql and seed-data.sql referenced but located in migrations)

scripts/
├── cleanup-project.js
├── merge-pdf-docs.js
├── verify-project-structure.js
├── rls-audit-and-fix.mjs
└── verify-rls.mjs

api/
├── send-email.cjs              # Netlify function for email
└── send-email.js
```

---

## 4. Key Patterns & Conventions

### Service Layer Pattern

All database operations go through centralized service classes. Each service:
1. Imports `supabase` and `isSupabaseConfigured` from `config/supabase.ts`
2. Imports `simpleAuth` from `utils/simpleAuth.ts` for current user
3. Uses Supabase client queries with proper error handling (`if (error) throw error`)
4. Returns typed data
5. Checks `isSupabaseConfigured` before write operations

**Example from `leadService.ts`:**
```typescript
async getLeads(filters?: LeadFilters, page: number = 1, perPage: number = 20): Promise<PaginatedResponse<Lead>> {
    let query = supabase.from('leads').select(`*, customer:customers(*), company_settings:company_settings(*)`, { count: 'exact' });
    // ... filters applied conditionally
    const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, to);
    if (error) throw error;
    return { data: data || [], count: count || 0, page, per_page: perPage, total_pages: Math.ceil((count || 0) / perPage) };
}
```

### Pagination Pattern

All listing endpoints return `PaginatedResponse<T>`:
```typescript
interface PaginatedResponse<T> {
  data: T[];
  count: number;
  page: number;
  per_page: number;
  total_pages: number;
}
```

### Error Handling Convention

```typescript
try {
    await service.someOperation();
    showSuccess('Operation completed successfully!');
} catch (error) {
    console.error('Operation failed:', error);
    showError(`Failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
}
```

### Invoice Numbering & Multi-Entity Sequence Isolation

Invoice numbers are generated strictly per legal entity to ensure sequence independence and clear jurisdiction identification:
- **India Legal Entity (IND):**
  - **Format:** `INV/YYYY/MM/###` (e.g., `INV/2026/09/010`), retaining dynamic padding (3 digits until reaching 1000, then 4 digits: `001`, `010`, `1000`).
  - **Financial Year:** Starts April 1 (`fyStartMonth: 4`, format `YYYY-YY` e.g., `2026-27`). Annual reset aligns with Indian fiscal year.
  - **Sequence Isolation:** Counter is maintained independently in `invoice_settings` (for India company or global default) and counts only IND entity invoices (excluding `/IRL/` numbers).
- **Ireland Legal Entity (IRL):**
  - **Format:** `INV/IRL/YYYY/MM/XXXX` (e.g., `INV/IRL/2026/09/0001`), strictly requiring 4-digit zero padding (`0001`, `0002`, ..., `0015`).
  - **Financial Year:** Calendar year (`fyStartMonth: 1`, format `YYYY` e.g., `2026`), resetting annually on January 1.
  - **Sequence Isolation:** Counter is maintained independently in `invoice_settings` (`company_settings_id` = Ireland entity ID). Scans existing IRL invoices (`INV/IRL/YYYY/%`) to ensure zero sequence collisions.
- **Service Implementation (`src/services/invoiceService.ts`):**
  - `resolveCompanyEntity(companySettingsId)`: Introspects `country_id`, `country.code`, `cro_number`, `vat_number`, or default company to resolve `isIrish` and `entityCode: 'IND' | 'IRL'`.
  - `getInvoiceSettings(companySettingsId)`: Entity-aware retrieval with automatic in-memory and database fallbacks for both Ireland (`INV/IRL/YYYY/MM/XXXX`, 23% VAT, calendar FY) and India (`PREFIX/YYYY/MM/###`, 18% GST, April FY).
  - `previewInvoiceNumber`, `generateNextInvoiceNumber`, `generateInvoiceNumber`: Route through shared `calculateNextInvoiceDetails` with entity-isolated invoice counts and sequence tracking.
  - Entity-context propagation: `quoteService.convertToInvoice`, `invoiceService.createInvoicesFromQuote`, `duplicateInvoice`, and subscription invoicing all pass `company_settings_id` to guarantee the resulting invoices belong to and are numbered for the appropriate legal entity.
- **Configuration UI (`src/components/admin/InvoiceSettings.tsx`):**
  - Displays `INV/IRL/YYYY/MM/XXXX` option in Number Format selector.
  - Automatically pre-populates Ireland defaults (prefix `INV/IRL`, calendar year, 23% VAT, GST disabled) when configuring settings for an Irish company.

### Entity-Specific Terms & Conditions (Irish Law vs Indian Law)

- **Problem Solved:** Irish entity invoices previously inherited Indian entity terms and conditions (referencing Indian jurisdiction, Lucknow UP courts, Indian GST, payments in INR, and "KDADKS Service Private Limited").
- **Irish Legal Entity:** **Kdadks Incorporation Limited** (Ireland).
- **Irish Legal Compliance (`src/data/invoiceTermsTemplates.ts`):**
  - **Governing Law & Jurisdiction:** Strictly governed by the laws of Ireland, subject to the exclusive jurisdiction of the Courts of Ireland in Dublin.
  - **Late Payments:** European Communities (Late Payment in Commercial Transactions) Regulations 2012 (S.I. No. 580/2012) incorporating Directive 2011/7/EU (ECB reference rate + 8% margin).
  - **VAT Compliance:** Value-Added Tax Consolidation Act 2010; Article 196 EU VAT Directive 2006/112/EC reverse charge mechanism for intra-EU B2B transactions.
  - **Currency & Settlement:** Euro (EUR €) electronic funds transfer (SEPA / IBAN / BIC) to Irish bank account.
  - **Scope Isolation:** Focused strictly on commercial invoicing terms (clauses 1–5: Governing Law & Dublin Courts, 30-day payment, S.I. 580/2012 late payment interest, EUR SEPA remittance, Irish VAT / reverse charge); contract-level clauses (Title/Ownership, GDPR, CRO registration) are managed under Master Services Agreements / Contracts.
- **Service Layer (`src/services/invoiceService.ts`):**
  - `getTermsTemplates(companySettingsId, isIrishOverride)`: Dynamically merges built-in entity-specific terms with DB templates, returning Irish terms templates for IRL companies and Indian terms for IND companies.
  - `createInvoice`, `updateInvoice`, and `createInvoiceFromQuote`: Enforce `getEffectiveInvoiceTerms(terms, isIrish)` to automatically sanitize and prevent Indian terms from persisting on Irish invoices.
- **UI & PDF Generation (`InvoiceManagement.tsx`, `CreateInvoice.tsx`, `EditInvoice.tsx`, `InvoiceGenerator.tsx`):**
  - Invoice creation initializes with Irish default terms when the selected company or customer is Irish.
  - Template dropdown displays entity-specific General, Payment, and Service terms.
  - PDF generation (`downloadPdf` and `emailPdf`) and live HTML preview dynamically enforce Irish law terms for all Irish entity invoices (`/IRL/`, EUR currency, or Ireland company).
- **Database Migration (`database/migrations/047_irish_entity_terms_templates.sql`):**
  - Seeds Irish General, Payment, and Service templates in `terms_templates`.
  - Automatically updates any existing Irish entity invoices where Indian jurisdiction terms had been copied.

### Currency Handling

- Currency determined by customer's country
- `getCurrencyInfo(customer)` returns `{ symbol, name, code }`
- `formatCurrencyWithSymbol(amount, currencyCode)` from `currencyConverter.ts`
- PDF generation uses ASCII-safe currency symbols (Rs., $, EUR, etc.) to avoid Unicode issues with Helvetica font
- Indian number formatting (lakh/crore system) in PDF generators
- `formatAmountInWords()` converts numbers to words (Indian system: crore/lakh/thousand)
- Responsive column wrapping via jsPDF `splitTextToSize`: Customer names (e.g. `customer.company_name` / `party_b_name`), attention lines, addresses, contact lines, tax fields, and company names in Quote (`QuoteManagement.tsx`), Contract (`contractPDFGenerator.ts`), and Invoice (`InvoiceManagement.tsx` download & email PDFs) are wrapped to column width bounds (85mm for two-column Bill To/From, `columnWidth` for Contract Parties and Signature blocks), preventing horizontal truncation on long customer names (e.g. `IRL-2026-0006`).
- **Dashboard tile currency convention:** Admin dashboard stat tiles (`InvoiceManagement.tsx`, `IncomeManagement.tsx`) MUST derive their currency code from the active `selectedCompany` entity (`getCompanyCurrency(selectedCompany)` / `selectedCompany?.country?.currency_code`) rather than defaulting to `'INR'`, so Ireland-entity tiles render `€` and India-entity tiles render `₹`.
- **Manual transactions (`manual_transactions.net_amount`):** `net_amount` is a PostgreSQL `GENERATED ALWAYS` column (`013_expense_finance_management.sql`). `CreateTransactionData` (`src/types/finance.ts`) omits `net_amount`, `IncomeEntryModal.handleSubmit` (`IncomeManagement.tsx`) excludes `net_amount` from `onSave`, and `financeService.ts` strips DB-generated/read-only columns (`net_amount`, `id`, `transaction_number`, `created_at`, `updated_at`) via `sanitizeManualTransactionPayload()` in both `createTransaction` and `updateTransaction`.

### Multi-Entity Filtering

Every admin component uses `useCompanyContext()` to get `selectedCompany`:
- `entityId = selectedCompany?.id ?? null`
- Entity filter: `{ company_settings_id: selectedCompany?.id }`
- Shared/sentinel value: `'__shared__'` represents "All Entities" (null `company_settings_id`)
- Country-specific defaults: `selectedCompany?.country?.currency_code || 'INR'`

### Modal Pattern

```tsx
const [showModal, setShowModal] = useState(false);
const [modalMode, setModalMode] = useState<'view' | 'edit' | 'add'>('view');
const [selectedLead, setSelectedLead] = useState<Lead | null>(null);

const openModal = (mode: 'view' | 'edit' | 'add', lead?: Lead) => {
    setModalMode(mode);
    setSelectedLead(lead ?? null);
    // Initialize form data based on mode
    setShowModal(true);
};
```

### Toast Notifications

- `useToast()` hook from `src/components/ui/ToastProvider.tsx`
- Methods: `showSuccess()`, `showError()`, `showWarning()`, `showInfo()`
- Wrapped at app root via `ToastProvider` in `Router.tsx`

---

## 5. CRM Pipeline & Subsystem Workflows

The complete sales pipeline with status/stage transitions:

### Lead Management (`src/components/lead/LeadManagement.tsx`)

**Status Flow:** `new` → `contacted` → `qualified` → `converted` / `disqualified`

- Quick Create tab for fast lead entry with Submitter Name (`submitter_name`) and Assigned Person Name (`assigned_person_name`) free-text fields
- **Database Schema & Graceful Fallback:** Migration `database/migrations/041_add_submitter_and_assigned_person_to_leads.sql` adds `submitter_name` and `assigned_person_name` text columns to `leads`. `leadService.ts` includes `isColumnMissingError` detection and fallback handling so saving leads operates safely both before and after applying DB schema changes.
- Dashboard with stats cards (total, new, qualified, converted)
- Submitter & Assigned Person columns displayed in All Leads and Dashboard Recent Leads tables
- Entity association with `__shared__` sentinel for shared leads
- Notes support via `leadActivityService` (activity_type: 'note')
- PAN validation regex: `^[A-Z]{5}[0-9]{4}[A-Z]{1}$`
- GSTIN/VAT/CRO fields shown conditionally based on country
- Lead number generated via `get_next_lead_opportunity_number({ p_record_type: 'lead' })`
- **Lead to Draft Opportunity Conversion:** Admin users can generate a draft Opportunity entity directly from any existing Lead via dedicated action button or modal. Maps standard fields (Account/Customer, Expected Revenue, Currency, Stage, Target Close Date, Description) and auto-creates/links Customer records via `invoiceService.createCustomer` (ensuring sequential `customer_code` generation like `2026-0001` and display IDs formatted as `IND-2026-0001` / `IRL-2026-0001`) while maintaining strict multi-entity data isolation (`company_settings_id`).
- **Follow-up Tasks tab** for managing task priorities (low/medium/high/urgent), due dates, recurring follow-ups (daily/weekly/monthly/quarterly), and task assignments
- **Timeline & Alerts tab** for unified chronological activity log combining all touchpoints (calls, emails, meetings, notes, tasks, status changes)
- Automated alerts for overdue tasks, stale leads (14+ days no activity), and upcoming due dates

### Opportunity Management (`src/components/lead/OpportunityManagement.tsx`)

**Stage Flow:** `prospecting` → `qualification` → `proposal` → `negotiation` → `closed_won` / `closed_lost`

- Linked to leads (only qualified leads shown for association)
- **Opportunity to Draft Quote Generation:** Admin users can create a draft Quote entity directly from an existing Opportunity. Admin override controls permit draft quote generation across stages prior to Closed Won.
- **Transferred Details & Line Items:** Transfers project metadata, contact info, estimated timeframe, line items, unit prices, tax rates, and terms & conditions into the new draft Quote while strictly enforcing company entity context isolation (`company_settings_id`).
- Pipeline value tracking (open vs closed)
- Opportunity number: `get_next_lead_opportunity_number({ p_record_type: 'opportunity' })`

### Admin Permissions & Override Controls (`src/utils/adminPermissions.ts`)

- Centralized role-based permission system (`UserRole: 'admin' | 'manager' | 'sales_rep'`)
- Admin override controls for stage requirements during Opportunity to Quote conversion
- Multi-entity boundary isolation validation (`validateCompanyBoundary`) enforcing strict company data isolation across Lead, Opportunity, and Quote lifecycles.

### Quote Management (`src/components/quote/QuoteManagement.tsx`)

**Status:** `draft` → `sent` → `accepted` / `rejected` / `expired` / `converted`

- Service item calculation: `resource_count × quantity(months) × billable_hours × unit_price`
- Product item calculation: `quantity × unit_price`
- Discount support (percentage or fixed)
- Tax calculated on discounted subtotal (proportional allocation)
- Number to words conversion for Indian numbering system
- PDF generation with branding (header image / green bar fallback)
- Status badge positioned to the right of the Customer ("To:") block (right-aligned to right margin) to eliminate overlap with the Company contact details
- Company contact person lines constrained to 85mm column width with dedicated email/phone labels to prevent horizontal spillover
- Entity-aware dashboard stats tile formatting: queries stats with active entity context (`selectedCompany?.id`) and formats totals/icons dynamically in the entity's native currency (e.g. € for Ireland/IRL, ₹ for India/IN, $ for USA)
- Status badges with color coding
- Can convert accepted quote to invoice via `quoteService.convertToInvoice()`
- Automated draft contract creation workflow for accepted quotes: when a quote status is updated to `accepted` or when clicking "Create Draft Contract" on accepted quotes, reuses the exact feature-rich `CreateContractModal` component (`src/components/contract/CreateContractModal.tsx`). Pre-populates company legal details, customer data, quote total, items/deliverables scope of work, dates, and terms while enabling full tabbed editing (Basic Info, Parties, Sections, Milestones) and dynamic jurisdiction template switching (`IRL` Irish Law vs `IND` Indian Law).

### Contract Management (`src/components/contract/ContractManagement.tsx`)

- Overhauled contract PDF generator ([`contractPDFGenerator.ts`](file:///Users/prashant/Documents/Application%20directory/Kdadks/src/utils/contractPDFGenerator.ts)) with enterprise-grade typography, parties rendering, and table formatting:
  - Added `await this.addPartiesSection()` invocation in `generate()` (previously omitted during layout redesign), ensuring Parties information is placed after the Contract Title and before the Preamble / Numbered Sections.
  - Configured `includeParties?: boolean` in `ContractPDFOptions` (defaulting to `true`).
  - Enhanced `addPartiesSection()` with:
    - Page break check (`await this.checkPageBreak(35)`).
    - Corporate Blue header (`PARTIES TO THE AGREEMENT`) and Slate divider lines.
    - Comprehensive 2-column layout for Party A (First Party) and Party B (Second Party) with `splitTextToSize` line wrapping for company names, addresses, and contacts.
    - Full tax registration rendering: PAN (`party_a_pan`, `party_b_pan`), GSTIN (`party_a_gstin`, `party_b_gstin`), VAT Number (`party_a_vat_number`, `party_b_vat_number`), and CRO Number (`party_a_cro_number`, `party_b_cro_number`).
  - Smart proportional column width allocation (`colWeights` prioritizing description columns while narrowing `#` / `Phase` / `S.No` index columns).
  - Per-row footer boundary checking (`this.currentY + rHeight > this.contentEndY - 2`), preventing tables from overlapping page footers, branding banners, or page numbers.
  - Repeated table header rendering on multi-page table breaks.
  - Corporate Deep Blue accent bars (`#1e3a8a`), slate dark body text (`#1e293b`), and clean hanging bullet indents for section rendering.
- Database migration [`037_add_contracts_cro_vat_and_company_settings_id.sql`](file:///Users/prashant/Documents/Application%20directory/Kdadks/database/migrations/037_add_contracts_cro_vat_and_company_settings_id.sql) introducing `company_settings_id`, `customer_id`, `party_a_vat_number`, `party_a_cro_number`, `party_b_vat_number`, `party_b_cro_number` to `contracts` table.
- Implemented `safeInsertContract` and `safeUpdateContract` resilience handlers in [`contractService.ts`](file:///Users/prashant/Documents/Application%20directory/Kdadks/src/services/contractService.ts) to handle DB schema column updates seamlessly without throwing `PGRST204` errors.
- Separated Irish Entity tax fields (`party_a_vat_number`, `party_a_cro_number`, `party_b_vat_number`, `party_b_cro_number`) from Indian GSTIN/PAN fields across [`CreateContractModal.tsx`](file:///Users/prashant/Documents/Application%20directory/Kdadks/src/components/contract/CreateContractModal.tsx), [`EditContractModal.tsx`](file:///Users/prashant/Documents/Application%20directory/Kdadks/src/components/contract/EditContractModal.tsx), and [`contractService.ts`](file:///Users/prashant/Documents/Application%20directory/Kdadks/src/services/contractService.ts).
- Guaranteed explicit `company_settings_id` stamping across all contract creation and edit flows (`ContractManagement.tsx`, `CreateContractModal.tsx`, `EditContractModal.tsx`, `QuoteManagement.tsx`).
- Fixed `contractService.createContract` and `updateContract` payload validation to sanitize `template_id` UUID strings (`isUuid`). Prevents PostgreSQL `22P02` syntax errors when passing built-in jurisdiction template IDs (e.g. `builtin-irish-sow`).
- Fixed `contractService.generateContractNumber` entity prefix resolution to properly map `'IE'` / `'IRL'` to `'IRL'` (preventing Irish contracts from defaulting to `'IND'`).
- Enforced strict entity boundary isolation on `/admin/contracts` via `.eq('company_settings_id', company_settings_id)` in `contractService.getContracts` & `getStatistics`, ensuring Irish entity views strictly show contracts linked to the Ireland entity.
- Implemented entity-aware multi-currency display & conversion across Contract Dashboard and List Views:
  - `contractService.getStatistics`: Converts individual contract values to the selected entity's base currency (`INR` for India / IND entity, `EUR` for Ireland / IRL entity) using `exchangeRateService` before computing total contract value.
  - `CurrencyDisplay.tsx`: Extended with `targetCurrency` and `targetAmount` props, supporting automatic cross-currency conversion and rendering original contract currency alongside target base currency values (e.g., `$1,000.00 (~₹83,150.00)` for IND, `$1,000.00 (~€915.00)` for IRL).
  - `ContractManagement.tsx`: Updated `renderContractTable` (shared by Recent Contracts in Dashboard tab and Contracts tab list view) to render `<CurrencyDisplay>` targeted to the selected company's entity currency.
  - `ViewContractModal.tsx`: Displays converted contract values and milestone payment breakdown dynamically matching the active entity target currency (`INR` vs `EUR`).
- Implemented entity-aware multi-currency display & conversion across Opportunity Management (`OpportunityManagement.tsx` & `opportunityService.ts`):
  - `opportunityService.getOpportunityStats`: Converts opportunity estimated values to active entity base currency (`INR` for IND entity, `EUR` for IRL entity) before calculating total and open pipeline values.
  - `OpportunityManagement.tsx`: Open Pipeline dashboard tile renders total converted pipeline value in the entity base currency (`INR` for IND, `EUR` for IRL). Recent Opportunities (Dashboard tab) and All Opportunities tab list view render `<CurrencyDisplay>` showing opportunity currency & estimated value alongside converted base currency values (`$1,000.00 (~₹83,150.00)` for IND, `$1,000.00 (~€915.00)` for IRL).

### Record Payment — Non-Indian Entity Paid Amount Wrongly INR-Scaled

**Bug:** In `InvoiceManagement.tsx` → `submitMarkAsPaid()`, the entered payment amount was multiplied by `markAsPaidInvoice.exchange_rate` whenever the invoice's billed currency matched the entity's own settlement currency (`!isForeign`, e.g. an Ireland-entity invoice billed in EUR). `exchange_rate` on the `invoices` table always stores the *original currency → INR* rate (set in `invoiceService.createInvoice` for any `currency_code !== 'INR'`, regardless of entity), so for IRL/EUR invoices this silently inflated the stored `paid_amount` to an INR-scaled number while `paid_currency` still said `EUR` — the Invoices grid's `Paid:` badge (driven by `getInvoicePaidInfo()`, which prioritizes the raw `paid_amount`/`paid_currency` columns) then displayed a converted value labeled as EUR.

**Fix:** `entityAmount` in `submitMarkAsPaid()` is now simply the amount the admin typed (`const entityAmount = amount;`) — no exchange-rate multiplication in either branch. This is correct because: (a) when `isForeign`, the admin already manually enters the actual settlement-currency amount received; (b) when `!isForeign`, the invoice's currency already equals the entity's settlement currency, so no conversion is ever needed regardless of what `exchange_rate` (an unrelated original→INR rate) holds.

### Invoice Management — Per-Tab Routes

`InvoiceManagement.tsx` (`/admin/invoices`) has 3 tabs — Dashboard, Invoices, Create Invoice — previously tracked only via local `activeTab` state with no URL reflection. Each tab now has its own dedicated route for direct linking, bookmarking, and browser back/forward support:
- `/admin/invoices` → Dashboard tab
- `/admin/invoices/list` → Invoices tab
- `/admin/invoices/new` → Create Invoice tab

Implementation: `Router.tsx` registers all 3 paths to `<SimpleAdminDashboard />` (consistent with the rest of the admin shell pattern); `SimpleAdminDashboard.tsx`'s `pathToView` maps all 3 to the `'invoices'` `ActiveView` so `<InvoiceManagement />` still renders for any of them. Inside `InvoiceManagement.tsx`, a `tabFromPath(pathname)` helper derives the active tab from `location.pathname` (synced via a `useEffect` on `location.pathname` for back/forward navigation), and a `goToTab(tab)` helper replaces direct `setActiveTab(...)` calls at tab-switch sites (nav tab clicks, `openCreateInvoiceTab`, post-create redirect, `onCloseInvoice`) so switching tabs also calls `navigate(TAB_PATHS[tab])` to keep the URL in sync.

### Invoice Management (`src/components/invoice/InvoiceManagement.tsx`)

- 6000+ line component handling full invoice lifecycle
- Tab-based: dashboard, invoices, customers, products, settings
- IGST-compliant with HSN/SAC codes
- Multi-currency support (EUR, USD, INR) with live/cached exchange rate conversion via `exchangeRateService`.
- Multi-currency grid view displaying both primary currency and calculated INR value (`(~₹...)`) in both **Dashboard** and **Invoices** tabs.
- **Foreign Currency Invoice & Separate Paid Data Architecture**:
  - Invoices issued in foreign currencies retain their issued foreign currency total (`total_amount`) and the estimated/exchanged INR value at the time of invoice issuance (`inr_total_amount` / `inr_subtotal + inr_tax_amount`). `inr_total_amount` is NEVER overwritten upon payment.
  - When marked as paid by admin for an Indian Legal Entity, the exact INR amount received in the IND bank account is captured separately in `paid_amount`, `paid_currency: 'INR'`, and `paid_at` on the `invoices` table (and in `payments.inr_amount`).
  - **Invoices & Dashboard UI (`Amount & INR Value` column)**:
    - **Top Line (Invoice Amount)**: Shows issued foreign currency amount with historical exchange INR value at issue time via `<CurrencyDisplay amount={invoice.total_amount} currencyCode={invoice.currency_code} inrAmount={getInvoiceIssueInrAmount(invoice)} showBothCurrencies={true} conversionDate={invoice.invoice_date} />` (e.g., `€30.00 (~₹3,290.90)`).
    - **Bottom Line (`Paid:`)**: Displays the actual captured paid data directly without exchange-rate distortions or duplicate sums (`Paid: ₹2,969.40` for IND entity, or `Paid: €30.00` for foreign entities).
  - **Finance Reports & All Transactions (`src/services/financeService.ts`)**:
    - Groups payments by `invoice_id` and prioritizes genuine manual/admin payments over `AUTO-` sync trigger rows. Stale duplicate payment rows are automatically cleaned up in the background.
    - Resolves `actualAmount` and `actualCurrency` for IND entities using `inv.paid_amount || payment.inr_amount || payment.original_amount` in `'INR'`.
  - **Database Migration (`database/migrations/043_add_paid_amount_to_invoices.sql`)**:
    - Adds `paid_amount DECIMAL(15, 2)`, `paid_currency VARCHAR(10) DEFAULT 'INR'`, and `paid_at DATE` to `public.invoices` table, with backfill logic from the latest genuine payment in `payments`.
  - **Entity-Aware Record Payment Currency**: The "Record Payment" dialog (`getMarkAsPaidEntityInfo()` in `InvoiceManagement.tsx`) determines the *entity's own settlement currency* (INR for India, EUR for Ireland — via `isIndianCompany()` + `company.country.currency_code`) rather than hardcoding INR. When the invoice's billed currency differs from the entity's settlement currency, the field label switches to `{ENTITY_CURRENCY} Amount Received ({symbol})` (e.g. `EUR Amount Received (€)` for an Ireland-entity invoice billed in USD) and `paid_currency`/`original_currency_code` are stored as that entity currency — never forced to `'INR'` for non-Indian entities.
  - **Invoice Dashboard Entity Scoping**: `renderDashboard()` in `InvoiceManagement.tsx` calls `invoiceService.getInvoiceStats(selectedCompany?.id)` (previously omitted the entity id, causing tiles to aggregate across all entities). Dashboard tiles (Total Invoices, Total Revenue, Pending Amount, This Month) format amounts via `entityCurrencyCode = selectedCompany?.country?.currency_code || 'INR'` and render the matching icon badge symbol (`€` for Ireland, `₹` for India) instead of a hardcoded `₹`.

### Subscription Management — Action Menu Portal, Plan Deactivation Cascade & Draft Invoice Dates

- **Action Menu Dropdown Portal Fix (`src/components/admin/SubscriptionManagement.tsx`):**
  - **Issue:** Under `/admin/subscriptions/subscriptions`, the Action dropdown menu rendered inside table cells with `position: sticky; z-index: 10`. Because each subsequent table row creates its own stacking context and is later in DOM order, subsequent row action buttons and cells rendered on top of earlier rows' dropdown menus.
  - **Resolution:** Refactored `ActionMenu` to render via React's `createPortal(..., document.body)` with `z-[9999]`. Calculated viewport bounding rects safely, added flipping upwards when near bottom of viewport, and added automatic close on window scroll/resize.
- **Subscription Plan Deactivation Cascade & Auto-Sync (`src/services/subscriptionService.ts` & `SubscriptionManagement.tsx`):**
  - **Deactivation Cascade:** When a plan is deactivated via `subscriptionService.deactivatePlan(id)` or `updatePlan(id, { is_active: false })`, all linked subscriptions in `active` or `paused` status are automatically transitioned to `status = 'cancelled'`.
  - **Auto-Sync on Load:** `subscriptionService.getSubscriptions()` inspects loaded subscriptions; if any subscription is active or paused but its linked plan is inactive (e.g. legacy records such as `SUB/IND/2026/05/004`), it updates Supabase in the background setting `status = 'cancelled'` and updates the local state so the UI immediately reflects the cancelled status.
  - **Activation & Creation Guards:** `activateSubscription()` and `createSubscription()` reject attempts to activate or create active subscriptions against deactivated plans. In `ActionMenu`, the "Set Active" option is disabled with a clear tooltip if the linked plan is deactivated.
- **Manual Draft Invoice Generation Dates (`src/services/subscriptionService.ts` → `generateDraftInvoice`):**
  - When manually generating a draft invoice for an individual subscription from Subscriptions:
    - `invoice_date` is set to the **system date** (current local date, YYYY-MM-DD), which admins can modify if desired in the invoice functionality.
    - `due_date` is set to **`invoice_date + 10 days`** (YYYY-MM-DD), which admins can also modify post-draft.
    - Next billing cycle date calculation preserves the regular subscription cadence.
    - `invoiceService.generateDraftInvoicesFromSubscriptions()` is also aligned to 10 days due date.

### Lead/Opportunity Activity Tracking

`src/services/leadActivityService.ts` — tracks activities (call, email, meeting, note, task, status_change) for both leads and opportunities via polymorphic `lead_id` / `opportunity_id` foreign keys.

- `getLeadTimeline(leadId)` — generates unified chronological timeline merging activities, follow-up tasks, and status changes
- `getOpportunityTimeline(opportunityId)` — same for opportunities

### Lead Follow-Up Task Management

`src/services/leadFollowUpService.ts` — manages follow-up tasks with:
- CRUD operations for tasks with priorities (low/medium/high/urgent)
- Recurring follow-ups (none/daily/weekly/bi_weekly/monthly/quarterly)
- Task completion and cancellation workflows
- Overdue task detection
- Stale lead detection (configurable days of inactivity)
- Upcoming task reminders

### Customer 360° Hub (`src/components/customer/Customer360Hub.tsx`)

A centralized 360-degree operational dashboard connecting all records for a customer across Kdadks:
- **Core Service (`src/services/customer360Service.ts`):** Parallel fetching and metrics calculation aggregating Customer Profile, Contacts, Leads, Opportunities, Quotes, Contracts, Subscriptions, Invoices, Payments, B2B Relationships, and Contact Cross-Links.
- **Relationship Manager Support:** Free-text field `relationship_manager` in `public.customers` (added via migration `database/migrations/042_add_relationship_manager_to_customers.sql`), managed via `CustomerManagement.tsx` (Add/Edit modals and table view) and displayed prominently in the Customer 360° Hub top header banner and Overview tab details card.
- **Multi-Entity Currency Conversion:** Automatically detects the active entity context. For **Indian Entity**, all invoices, quotes, revenue metrics, and actual payment values are converted and displayed in **INR (₹)**. For **Irish Entity**, values are displayed in **Euro (€)**.
- **Type Definitions (`src/types/customer360.ts`):** Defines `Customer360Data` (includes `relationships[]` and `contactLinks[]`), `CustomerFinancialMetrics`, and `CustomerActivityTimelineItem`.
- **Executive KPI Cards:** Lifetime Revenue (LTV), Total Collected Revenue, Outstanding Balance, Subscription MRR, Open Sales Pipeline Value, and Opportunity Win Rate.
- **Tabbed Operational Drill-Down:** Overview, Contacts, Leads, Opportunities, Quotes, Contracts, Subscriptions, Invoices & Payments, Activity Timeline, **Hierarchy (B2B org chart)**, and **Contact Network (cross-company contacts)**.
- **Action Shortcuts:** Quick triggers to create Leads, Opportunities, Quotes, Invoices, Contracts, or Contacts prefilled with customer details.
- **Deep Linking & Navigation:** URL query params `?id=<customerId>&tab=<tabName>` — CustomerManagement has a direct "Hierarchy" button per row.

### B2B Hierarchy System (`src/services/customerHierarchyService.ts`)

- **Company ↔ Company Relationships** (`customer_relationships` table): parent, subsidiary, affiliate, partner, sibling, division, franchisor, franchisee, other. Adding a relationship auto-creates the inverse (e.g., adding A→parent→B auto-creates B→subsidiary→A).
- **Contact ↔ Company Cross-Links** (`contact_customer_links` table): A contact can serve multiple companies with different roles per company. Cross-links are additive to the existing primary company association.
- **Hierarchy Tree Builder:** `getCustomerHierarchyTree(customerId, maxDepth=2)` — builds a recursive org chart tree up to N levels.
- **UI Components:**
  - `CustomerHierarchyPanel.tsx` — visual org chart, add/remove relationship modal, relationship list (outgoing + incoming)
  - `ContactNetworkPanel.tsx` — per-contact cross-company links, expandable view, add/remove cross-link modal
- **Types:** `src/types/customerHierarchy.ts` — `CustomerRelationship`, `ContactCustomerLink`, `CustomerHierarchyNode`, `RELATIONSHIP_TYPE_LABELS`, `RELATIONSHIP_TYPE_BADGE_CLASSES`, `INVERSE_RELATIONSHIP`

### Role-Based Access Control (RBAC) System (`src/components/admin/roles/RoleManagement.tsx`)

A unified enterprise-grade access control and permissions management subsystem:
- **Core Service (`src/services/roleService.ts`):** Role CRUD with full editability across all fields by Super Admin, granular permission updates, Supabase Auth user registration/invitation (`supabase.auth.signUp`), user role mapping, audit logging, and `getSelectableUsers()` querying both `auth.users` (via `get_auth_users` RPC / `system_auth_users` view) and the `employees` directory.
- **Granular Permission Matrix:** 6 capability actions (`view`, `create`, `edit`, `delete`, `approve`, `export`) across 26 modules categorized into 7 core functional areas:
  - *CRM & Sales*: Leads, Opportunities, Customers, Customer 360 & Hierarchy, Quotes.
  - *Billing & Invoicing*: Invoices, Payments, Subscriptions, Rate Cards.
  - *Finance & Treasury*: Income, Operational Expenses, Financial Health & P&L.
  - *HR & People*: Employees, Attendance, Leave, Compensation & Payslips, Full & Final Settlement, Policies & SOPs, Performance Reviews.
  - *Governance & Legal*: Board Resolutions, Contracts & Templates, Announcements.
  - *Analytics & Reporting*: Reporting Hub across all business verticals.
  - *System & Security Admin*: Organization Settings, PDF Branding, Payment Gateways, Roles & Access Control.
- **Default System Roles & Presets:** Super Admin (unrestricted executive privileges, auto-assigned to `admin@kdadks.com`), Sales Manager, Finance & Billing Officer, HR Operations Manager, Legal & Compliance Officer, Auditor (Read-Only), and Employee / Staff Member (preserves `/employee` self-service portal workflows).
- **UI Components (`src/components/admin/roles/`):**
  - `RoleManagement.tsx` — Main shell with executive KPI cards and tab navigation (Roles, User Assignments, Access Matrix, Audit Activity).
  - `RoleListTab.tsx` — Role cards with status indicators, permission coverage progress bars, user count chips, and action triggers.
  - `RoleModal.tsx` — Role creation, editing, cloning, quick preset buttons, and category-grouped interactive permission matrix.
  - `UserAssignmentsTab.tsx` — User role assignment table with search, role/entity/status filters, and inline role switchers.
  - `UserAssignmentModal.tsx` — Modal supporting assignment of Supabase Auth accounts (`auth.users`) and employees (cleanly displayed with names and emails, hiding raw UUIDs), as well as direct invitation of new users.
  - `RoleAccessMatrixTab.tsx` — Side-by-side comparative grid matrix across all roles with CSV export.
  - `RoleAuditLogTab.tsx` — Chronological timeline of RBAC modifications with actor info.
- **Permissions Enforcer Hook (`src/hooks/useRolePermissions.ts`):** Provides `can(module, action)`, `hasAny(module)`, `currentRole`, `isAdmin`, and `isSuperAdmin` for any React component.

### Customer Service & IT Support Management (ITSM) Subsystem

A comprehensive enterprise-grade customer self-service and agent triage desk module (Phase 1 & Phase 2):
- **Core Services (`src/services/`):**
  - `customerAuthService.ts` — Web Crypto PBKDF2 SHA-256 customer password hashing, UUID ID / Customer Code / Email lookup (`findCustomerForAuth`), login verification, failed attempt lockouts (5 attempts -> 30 min lock), 24-hour token-based password reset, portal password changes, and admin onboarding passcode dispatch.
  - `itsmTicketService.ts` — Data access layer for tickets, comments, sequence numbering (`INC-YYYYMMDD-XXXX`, `REQ-YYYYMMDD-XXXX`, `PRB-YYYYMMDD-XXXX`), queue filters, bulk operations, state machine transitions, and real DB KPI triage metrics calculation.
  - `itsmSlaService.ts` — Mon-Fri 09:00 - 18:00 business hours SLA calculator, TTO/TTR stopwatch countdown logic, pause/resume engine, and badge color solver (`green`, `yellow`, `red`, `paused`, `completed`).
  - `itsmAttachmentService.ts` — Multi-file attachment metadata and storage bucket management (`itsm-attachments`).
  - `itsmCsatService.ts` — CSAT survey feedback submission supporting 5 structured questions (overall experience, response speed, agent support, technical quality, portal experience) with star ratings and comments per question.
- **Transactional Email Engine Integration (`src/services/emailService.ts`):**
  - Integrated Resend API infrastructure sending HTML/plain-text transactional emails for `sendAgentPasswordResetEmail` (staff 24h reset), `sendStaffWelcomeCredentialsEmail` (admin staff user provisioning credentials), `sendCustomerPasswordResetEmail` (customer 24h reset), `sendCustomerWelcomeCredentialsEmail` (onboarding temp passcode), `sendTicketCreatedEmail`, `sendTicketStatusUpdateEmail`, `sendTicketResolvedEmail`, and `sendTicketEscalatedEmail`.
- **UI Components & Security Gates (`src/components/itsm/`):**
  - `CustomerPortal.tsx` — Customer self-service portal (`/portal/tickets`, `/portal/invoices`, `/portal/profile`) protected by an explicit Customer Portal Sign-In gate (`customer_portal_session`) with interactive "Show Password" eye-icon toggles, UUID / Customer Code / Email lookup, assigned Customer ID display (e.g. `IND-2026-0001`), integrated contact management, priority matrix, multi-file attachments, real-time status feed, self-cancellation, 72-hour resolution sign-off & CSAT trigger, account invoices viewer, and dedicated **Account Profile & Security** tab with PBKDF2 password change forms (featuring password visibility toggles).
  - `CustomerResetPasswordModal.tsx` — Password reset request modal (email/Customer ID submission) and 24h reset token verification form with interactive show password toggles.
  - `ITSMAgentLogin.tsx` & `ITSMAgentResetPasswordModal.tsx` — Dedicated Service Desk Agent & Staff Sign-In screen with integrated **"Forgot Password?"** reset request modal and token password updater.
  - `AgentTriageDesk.tsx` — High-density internal triage desk (`/admin/itsm/tickets` and direct Phase 2 route `/itsm`), header integrated with `CompanySelector` for strict single-entity selection when staff is assigned to multiple entities, executive KPI summary cards powered purely by real DB queries, 7 Queue View tabs, dual SLA stopwatch countdown chips, multi-parameter search/filters, and bulk operations toolbar.
  - `ProtectedITSMRoute.tsx` — Route protection wrapper enforcing user authentication and `'itsm_tickets'` module RBAC permission checks for `/itsm` direct access.
  - `TicketDetailModal.tsx` — Workspace viewer with timeline, public/private agent notes (`is_internal = true` with yellow background & padlock icon), team @mentions, attachment preview/download, resolution notes, SOP/KB policy linking, and complete **Customer CSAT Survey Breakdown** displaying all 5 question star ratings and text comments inside `/itsm` and `/admin/itsm/tickets`.
  - `CSATModal.tsx` — Interactive 5-question customer feedback survey modal with star rating and comments for each category.

### HR Policy & SOP Management System

Provides enterprise-grade policy lifecycle management, jurisdiction-aware standard templates, digital employee acknowledgments, version tracking, and automated PDF exports (`/admin/hr/policies`).

1. **Policy Management Component (`src/components/hr/PolicyManagement.tsx`)**:
   - Tabbed UI for Policy List, Policy Details/Preview, Policy Form (Create/Edit), and Employee Acknowledgments Matrix.
   - Entity filtering (`useCompanyContext`), Category (Code of Conduct, Leave & Attendance, IT & Security, Health & Safety, Compensation, General), Jurisdiction (India, Ireland, USA, UK, UAE, Singapore), and Approval Status.
   - Rich Text Editor integration (`RichTextEditor.tsx` / TinyMCE) with structural JSONB section builders.

2. **Policy Service (`src/services/policyService.ts`)**:
   - CRUD operations on `policies` table with version incrementing (`version`, `template_version`).
   - Digital employee acknowledgment logging (`acknowledgePolicy`, `getPolicyAcknowledgements`) capturing IP addresses, timestamps, and version compliance.

3. **Jurisdiction Policy Templates (`src/data/jurisdictionPolicyTemplates.ts`)**:
   - Prefilled policies for legal jurisdictions:
     - **India (IN)**: POSH policy, Standing Orders, Shops & Establishments compliance, PF & Gratuity clauses.
     - **Ireland (IE)**: Organisation of Working Time Act compliance, Sick Leave Act 2022, GDPR data protection.
     - **United States (US)**: At-will employment disclaimers, FLSA overtime classification, FMLA leave.
     - **UK (GB)**: Employment Rights Act 1996 compliance, Working Time Regulations 1998, Statutory Sick Pay.
     - **UAE (AE)**: UAE Labour Law (Federal Decree-Law No. 33 of 2021) compliance, End of Service Gratuity rules.
     - **Singapore (SG)**: Employment Act (Cap. 91) compliance, CPF regulations.

4. **Policy PDF Generator (`src/utils/policyPDFGenerator.ts`)**:
   - Generates publication-ready policy PDFs applying company branding header, table of contents, section numbering, disclaimer boxes, and signatory metadata blocks.

### HR Employee Document Management Subsystem

Provides comprehensive document upload, verification status tracking, replacement, and secure storage for employee onboarding and compliance documents (`/admin/hr/employees` via `EmployeeDocumentManager.tsx`).

- **Storage Bucket:** `employee-documents` (Supabase Storage bucket with 5MB file size limit and MIME validation allowing PDF, JPEG, PNG, WEBP).
- **Supported Document Types:** Aadhar Card, PAN Card, Passport, Driving License, Voter ID, Education Certificate, Experience Letter, Bank Account Proof, Medical Certificate, Resume/CV, Photograph, Other.
- **Verification Status Lifecycle:** `pending` → `verified` | `rejected` | `expired`.
- **Status Verification Modal:** Allows HR administrators to set verification status, assign verification timestamps, and record verification comments/notes.
- **Document Actions:** File upload, document replacement (`replacingId`), document preview via `DocumentPreviewModal.tsx`, direct file download, and secure deletion with confirmation dialog (`ConfirmDialog`).
- **Service Layer (`src/services/employeeDocumentService.ts`):** Handles file uploads, path sanitization (`employee_id/timestamp_filename`), UUID verification, database CRUD on `employment_documents`, signed URL generation, and storage cleanup.
- **Entity-Aware Employee ID & Document Number Generation (`src/services/employeeService.ts`):**
  - `resolveEmployeeEntity(companySettingsId)` — resolves whether the target company entity is the Ireland (IRL) entity (country code `IE`/`IRL`, or presence of `cro_number`/`vat_number`), mirroring `invoiceService.resolveCompanyEntity`.
  - `generateEmployeeId(department, companySettingsId)` — keeps the existing India format (`{DEPT_PREFIX}-000001`, e.g. `KDA-000001`) for the IND entity, and embeds `IRL` into the prefix for the Ireland entity (e.g. `KDA-IRL-000001`). The next sequence number is derived by scanning `employees.employee_number` for the exact entity-qualified prefix (scoped additionally by `company_settings_id` when provided), guaranteeing independent, collision-free sequences per entity.
  - `generateDocumentNumber(documentType, companySettingsId)` — keeps the existing India format (e.g. `OL/2026/09/001`) and embeds `/IRL` into the prefix for Ireland (e.g. `OL/IRL/2026/09/001`). The sequence is derived by scanning `employment_documents.document_number` for the entity+period prefix rather than relying solely on the shared global `hr_document_settings` counter (which is still incremented for legacy/audit purposes but no longer determines the emitted number).
  - `getEmployees(company_settings_id)` now filters strictly via `.eq('company_settings_id', ...)` (previously also matched rows with `company_settings_id IS NULL`, leaking unassigned employees into every entity's view).
  - `EmploymentDocuments.tsx` reloads `employees`/`documents`/`salarySlips` whenever `selectedCompany` changes (previously only ran once on mount), and client-side filters the documents/salary-slip lists to employees belonging to the active entity.
- **Entity Filtering Across Remaining HR Modules:** Several HR services (`compensationService`, `performanceFeedbackService`, `leaveAttendanceService`) are not entity-scoped server-side (no `company_settings_id` column on their tables). The following components now client-side filter their results to the `employees` list already scoped via `employeeService.getEmployees(selectedCompany?.id)`, and reload when `selectedCompany` changes:
  - `src/components/admin/CompensationManagement.tsx` (`/admin/hr/compensation`): `loadData()` now depends on `selectedCompany` and filters `compensations`/`increments`/`bonuses` to entity employee ids. Currency formatting is entity-aware — `formatCurrencyForEntity(amount, currencyCode)` (module-level) is shadowed by a local `formatCurrency(amount)` closure in the main component and each sub-component (`CompensationTable`, `IncrementsTable`, `BonusesTable`, `CompensationModal`) that resolves the currency from `selectedCompany?.country?.currency_code` (`getEntityCurrencyCode`/`getEntityCurrencySymbol`), rendering `€` for Ireland and `₹` for India instead of a hardcoded INR formatter.
  - `src/components/admin/PerformanceFeedback.tsx` (`/admin/hr/performance`): `loadData()` filters `performanceFeedbackService.getFeedback()` results to entity employee ids (no currency values in this module).
  - `src/components/hr/LeaveManagement.tsx` (`/admin/hr/leave`): `filteredApplications` now also requires the application's `employee_id` to belong to the entity-scoped `employees` list (no currency values — leave is day-based).
  - `src/components/hr/AttendanceManagement.tsx` (`/admin/hr/attendance`): `loadAttendanceRecords()` (the "View Records" tab, single-date across all employees) filters `leaveAttendanceService.getAttendanceByDate()` results to entity employee ids. The Monthly Summary tab was already inherently entity-scoped since it filters by a `selectedEmployee` chosen from the entity-scoped dropdown. `company_holidays` (Holiday Calendar tab) has no `company_settings_id` column and remains global (out of scope — would require a migration).

### Admin Document Library & Multi-Source Storage Management Subsystem

Provides an enterprise-grade centralized document vault and distributed contextual attachment mechanism across the Admin Portal (`/admin/documents` via `DocumentLibrary.tsx`).

- **Entity-Specific Unique Document Identifier (`IND/DOC/XXXX` vs `IRL/DOC/XXXX`):**
  - Every uploaded document receives an auto-sequenced 4-digit zero-padded identifier prefixed by entity jurisdiction:
    - **India Entity:** `IND/DOC/XXXX` (e.g., `IND/DOC/0001`, `IND/DOC/0002`).
    - **Ireland Entity:** `IRL/DOC/XXXX` (e.g., `IRL/DOC/0001`, `IRL/DOC/0002`).
  - Auto-sequencer (`AdminDocumentService.generateDocumentNumber`) queries the database for existing `${prefix}%` records and increments the highest numerical suffix.
  - Live identifier preview is displayed interactively in the upload dialog (`DocumentUploadModal.tsx`) when choosing between company entities.
  - Identifiers and entity flags (`🇮🇳 IND` / `🇮🇪 IRL`) are displayed in the Document Library (Table View, Grid View, Preview Modal) and on record attachment cards.
- **Dual-Mode Document Attachment & Selection (Income & Expenses):**
  - Forms throughout the Admin Portal (Additional Income `/admin/income` and Expense Management `/admin/expenses`) integrate `<DocumentAttachmentZone>` with two distinct workflows:
    1. **Upload New Document:** Direct file picker uploading files directly into Supabase Storage with contextual linkage.
    2. **Select from Library (`SelectFromLibraryModal.tsx`):** Allows searching, filtering, and selecting pre-existing documents from the Document Library by category, entity (`IND`/`IRL`), or title/filename without duplicating files in storage.
  - Table rows in Income Management and Expense Management display interactive attached document badges with quick previews and downloads.
- **Shared Inbound Email Dual-Entity Resolution (`contact@kdadks.com`):**
  - Because `contact@kdadks.com` is shared across both India and Ireland entities, inbound emails are resolved via a multi-tiered pipeline:
    1. **High-Confidence Keyword Heuristics:** Scans subject and message body for tags (`[IRL]`, `[IND]`, `KDADKS Ireland`, `KDADKS India`).
    2. **Tax & Jurisdiction Cues:** Evaluates entity hints (CRO, VAT 3, Revenue.ie, EUR, €, Dublin vs. GSTIN, PAN, INR, ₹, Bengaluru, Mumbai).
    3. **Ambiguity Handling & 1-Click Association:** If an email is ambiguous, it is saved with `entity_association_status: 'pending_review'`, flagged in the Document Library with an animated `⚠️ Needs Entity` badge, and filtered via a dedicated "Needs Entity Review" toggle. Admins can associate the document to India or Ireland with 1 click using the `AssignEntityModal` (supported for both single records and bulk multi-selection).
- **Storage Bucket (`admin-documents`):** Dedicated Supabase Storage bucket (25MB file size limit per document, supporting PDF, PNG, JPG, WEBP, SVG, DOC, DOCX, XLS, XLSX, CSV, TXT) with public read and authenticated CRUD RLS policies. Fallback gracefully to `employee-documents` or object URLs if unconfigured.
- **Three Upload Workflows:**
  1. **Direct UI Upload:** Single and multi-file drag-and-drop file upload dialog (`DocumentUploadModal.tsx`) with category assignment (`general`, `income_invoice`, `expense_invoice`, `customer_invoice`, `vendor_bill`, `contract_agreement`, `bank_proof`, `tax_compliance`, `receipt`, `identity_proof`, `email_attachment`, `other`), title, description, tags, and entity selection (`useCompanyContext`).
  2. **Contextual Entity Attachments:** Embedded in forms across the Admin Portal via reusable `<DocumentAttachmentZone>` (Income, Expenses, etc.).
  3. **Inbound Email Ingestion (`contact@kdadks.com`):**
     - Netlify serverless webhook function `netlify/functions/inbound-email.js` accepts authenticated JSON payloads from Microsoft 365 / Power Automate, including Graph `contentBytes` attachments.
     - Microsoft 365 mailbox delivery must be connected to the webhook with a Power Automate flow; the endpoint does not receive email directly from SMTP.
     - Requires `INBOUND_EMAIL_WEBHOOK_SECRET` plus a Supabase server-side secret key. Upload and metadata failures return errors instead of success-shaped records.
     - Extracts base64 attachments, uploads them into Supabase Storage under `email_attachment/`, and records metadata in `documents` with `source: 'email'`, `source_email: from`, `source_email_subject: subject`, `document_number`, and original timestamp.
     - UI modal `InboundEmailSetupGuideModal.tsx` provides production setup instructions and a copyable inbound address; no client-side email simulator is included.
- **Single & Bulk Downloads:**
  - **Single Download:** Direct or stream download of individual documents (`AdminDocumentService.downloadDocument`).
  - **Bulk ZIP Download:** Zero-dependency, pure TypeScript client-side PKZIP generator (`src/utils/zipUtils.ts` via `createZipBlob`), calculating standard CRC-32 and packaging selected files into a single `.zip` file (`kdadks_documents_YYYY-MM-DD.zip`) with a live packaging progress dialog.
  - **Bulk Sequential Download:** Multi-file sequential browser download with non-blocking delays.
- **Search & Multi-Axis Filtering:** Filter by text search, entity (`All Entities`, `🇮🇳 India IND`, `🇮🇪 Ireland IRL`, `⚠️ Needs Entity Review`), category, source (`ui`, `contextual`, `email`), date of upload (Today, Past 7 Days, Past 30 Days, All Time), sorting (newest/oldest upload, name, size), and view toggle (Table View vs Grid View).
- **Service Layer (`src/services/adminDocumentService.ts`):** Complete data access layer for document upload, bulk upload, entity resolution (`resolveCompanyEntity`, `generateDocumentNumber`, `associateDocumentWithEntity`), entity linking (`linkDocumentsToEntity`), querying (`getDocuments`), and single/bulk deletion (`deleteDocument`, `bulkDeleteDocuments`).
- **Types (`src/types/adminDocument.ts`):** `AdminDocument`, `DocumentCategory`, `DocumentEntityType`, `DocumentSource`, `DocumentEntityCode`, `EntityAssociationStatus`, `CreateDocumentPayload`, `DocumentFilters`, `BulkDownloadProgress`.
- **RBAC Module (`SystemModule` & `MODULE_DEFINITIONS`):** `documents` module added under Governance with `view`, `create`, `edit`, `delete`, `export` actions.
- **Database Migration (`database/migrations/046_admin_document_library.sql`):** Creates `documents` table, performance indexes, RLS policies, and registers `admin-documents` storage bucket.

---

## 6. Database Schema

The database uses **25+ interconnected tables** with foreign key relationships (Supabase PostgreSQL with RLS):

### Core Tables

| Table              | Relationships / Purpose |
|--------------------|-------------------------|
| `countries`        | Referenced by customers, company_settings |
| `company_settings` | → countries, invoice_settings |
| `invoices`         | → customers, invoice_items, products, company_settings, invoice_settings |
| `customers`        | → countries, company_settings — PBKDF2 hash, reset tokens |
| `invoice_items`    | → invoices, products |
| `products`         | → company_settings |
| `invoice_settings` | → company_settings |
| `payments`         | → invoices |
| `terms_templates`  | → company_settings |

### CRM & Customer Tables

| Table              | Relationships / Purpose |
|--------------------|-------------------------|
| `customer_contacts`| → customers, company_settings |
| `leads`            | → customers, company_settings, countries |
| `opportunities`    | → leads, customers, company_settings |
| `lead_activities`  | → leads, opportunities (polymorphic) |
| `lead_follow_up_tasks` | → leads, opportunities, company_settings |
| `quotes`           | → customers, company_settings |
| `quote_items`      | → quotes, products |
| `customer_relationships` | → customers (from/to), company_settings — B2B many-to-many company hierarchy |
| `contact_customer_links` | → customer_contacts, customers — many-to-many contact-to-company cross-links |

### Support & Governance Tables

| Table                   | Relationships / Purpose |
|-------------------------|-------------------------|
| `itsm_tickets`          | → customers, company_settings — INC/REQ/PRB tickets, SLAs, priorities |
| `itsm_ticket_categories`| ITSM ticket category directory |
| `itsm_comments`         | → itsm_tickets — public customer responses & private agent notes |
| `itsm_attachments`      | → itsm_tickets — file attachments metadata |
| `itsm_csat_surveys`     | → itsm_tickets — 5-question rating & comment feedback |
| `contracts`             | → customers, company_settings — legal contracts, CRO/VAT numbers, milestones |
| `board_resolutions`     | → company_settings — corporate board resolutions & voting |
| `documents`             | → company_settings — central Document Library, attachments, inbound emails |
| `announcements`         | → company_settings — target audience announcements |
| `subscriptions`         | → customers, company_settings — SUB-YYYY-XXXX recurring plans |

### HR & Security Tables

| Table                  | Relationships / Purpose |
|------------------------|-------------------------|
| `employees`            | → company_settings, countries |
| `employee_compensation`| → employees |
| `attendance_records`   | → employees |
| `leave_requests`       | → employees |
| `salary_slips`         | → employees |
| `employment_documents` | → employees — employee document vault & verification metadata |
| `full_final_settlements`| → employees |
| `salary_increments`    | → employees |
| `policies`             | → company_settings — HR policies & SOP documents with JSONB sections |
| `policy_acknowledgements`| → policies, employees — digital signature logs |
| `roles`                | → company_settings — System and custom RBAC roles with JSONB permission mapping |
| `user_role_assignments`| → roles, company_settings — User-to-role mappings with entity scoping & Supabase auth |
| `role_audit_logs`      | Chronological audit log of RBAC modifications |

### Key Functions & RPCs
- `get_next_lead_opportunity_number(p_record_type)` — generates LEAD/OPP numbers with sequence per year
- `get_next_subscription_number(p_year)` — generates SUB-YYYY-XXXX subscription numbers
- `get_next_itsm_ticket_number(p_record_type)` — generates INC/REQ/PRB support ticket numbers
- `calculate_business_deadline(start_time, hours)` — calculates business hours SLA deadlines (Mon-Fri 09-18)
- `get_auth_users()` — RPC exposing Supabase `auth.users` securely for RBAC user assignment

### Database Migrations Directory (`database/migrations/`)

Migrated database files in order:
- `002_add_pdf_branding_images.sql` — PDF branding headers & footers
- `003_add_intl_banking_to_invoices.sql` — International banking IBAN/SWIFT fields
- `003_add_quote_project_fields.sql` — Quote project dates & metadata
- `004_add_salary_slips_table.sql` — Salary slips table schema
- `005_add_organization_details.sql` — Organization legal details
- `006_add_missing_employee_fields.sql` — Employee profile enhancements
- `007_full_final_settlement.sql` — Full & final settlement schema
- `008_enhance_invoices_with_quote_features.sql` — Quote item parity in invoices
- `009_employee_uploaded_documents.sql` — Employee document table schema
- `010_announcements.sql` — Announcements table & target audience
- `011_performance_feedback.sql` — Performance appraisal schema
- `012_compensation_management.sql` — Compensation & salary breakdown schema
- `013_expense_finance_management.sql` — Expenses, non-invoice income & finance tables
- `014_invoice_payments_sync.sql` — Payment-to-invoice status synchronization
- `015_multi_currency_support.sql` — Exchange rates & multi-currency schema
- `016_fix_expense_number_generation.sql` — Expense ID sequence generator
- `017_intern_document_templates.sql` — Internship document templates
- `018_employee_notes_rehire_intern_conversion.sql` — Employee notes & workflow flags
- `019_per_company_invoice_settings.sql` — Entity-isolated invoice settings
- `020_employee_documents_bucket_and_rls.sql` — Storage bucket `employee-documents` & RLS policies
- `021_update_invoice_number_format.sql` — Invoice sequence format updates
- `022_add_iban_swift_to_company_settings.sql` — Company IBAN/SWIFT columns
- `023_add_cro_vat_to_company_settings.sql` — Irish CRO & VAT registration columns
- `024_increase_pan_length.sql` — PAN regex & character length fix
- `025_lead_opportunity_workflow.sql` — CRM Lead & Opportunity tables
- `026_lead_opportunity_id_sequences.sql` — Lead & Opportunity sequence RPC `get_next_lead_opportunity_number`
- `027_fix_lead_country_foreign_key.sql` — Country foreign key constraints
- `028_add_lead_currency_code.sql` — Currency code column on leads
- `029_lead_follow_up_tasks.sql` — Follow-up task table schema
- `030_customer_contacts.sql` — Multiple contacts per customer
- `031_add_completion_notes_to_lead_follow_up_tasks.sql` — Follow-up task completion notes
- `032_add_company_settings_id_to_subscription_plans.sql` — Subscriptions multi-entity isolation
- `033_customer_b2b_hierarchy.sql` — B2B hierarchy `customer_relationships` & `contact_customer_links`
- `034_subscription_unique_ids_and_drafts.sql` — Subscription sequence RPC `get_next_subscription_number`
- `035_policy_sop_management.sql` — `policies` & `policy_acknowledgements` tables with JSONB sections
- `036_role_based_access_control.sql` — RBAC tables `roles`, `user_role_assignments`, `role_audit_logs`, & `system_auth_users` view
- `037_add_contracts_cro_vat_and_company_settings_id.sql` — Irish CRO/VAT & entity ID on contracts
- `038_itsm_support_portal.sql` — ITSM support tables, SLA calculation function & sequence RPC `get_next_itsm_ticket_number`
- `039_customer_auth_credentials.sql` — Customer PBKDF2 password hash & reset token columns
- `040_itsm_csat_multi_question.sql` — Added `responses` JSONB column to `itsm_csat_surveys` for 5-question breakdown
- `041_add_submitter_and_assigned_person_to_leads.sql` — Submitter and assigned person fields for leads
- `042_add_relationship_manager_to_customers.sql` — Relationship manager field for customers
- `043_add_paid_amount_to_invoices.sql` — Separate paid amount, paid currency, and paid date fields for invoices
- `044_irl_entity_invoice_numbering.sql` — Multi-entity unique invoice numbering and IRL `INV/IRL/YYYY/MM/XXXX` format configuration

**Important:** `.gitignore` ignores `*.sql` at root — SQL files must be in subdirectories (`database/migrations/`) to be tracked.

---

## 7. Development Workflow

### Setup

```bash
npm install          # Install dependencies
cp .env.example .env # Configure environment variables
npm run dev          # Start dev server (http://localhost:3000)
```

### Environment Variables Required

| Variable                       | Purpose                          |
|--------------------------------|----------------------------------|
| `VITE_SUPABASE_URL`            | Supabase project URL             |
| `VITE_SUPABASE_PUBLISHABLE_KEY`| Supabase publishable key         |
| `RESEND_API_KEY`               | Email service API key            |
| `SENDER_EMAIL`                 | Default sender email             |
| `VITE_RECAPTCHA_SITE_KEY`      | reCAPTCHA Enterprise site key    |
| `VITE_RECAPTCHA_SECRET_KEY`    | reCAPTCHA Enterprise secret key  |
| `GOOGLE_CLOUD_PROJECT_ID`      | Google Cloud project for reCAPTCHA |

**Note:** Legacy keys (`VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) are commented out in `.env.example` — new keys use `PUBLISHABLE`/`SECRET` naming.

### Build & Deploy

```bash
npm run build        # Production build (tsc && vite build)
npm run preview      # Preview production build locally
npm run lint         # ESLint with TypeScript rules
npm run dev:api      # Start local API server (node dev-server.cjs)
npm run dev:email    # Start local email server
npm run dev:full     # Start both dev and API concurrently
npm run deploy       # Full deployment script
npm run deploy:netlify   # Deploy to Netlify
npm validate         # Validate deployment configuration
```

### Database Setup (Required for Invoice/CRM/ITSM Features)

1. **Schema:** Run migrations from `database/migrations/` in Supabase SQL Editor
2. **RLS:** Run `scripts/configure-rls.sql` or `scripts/rls-audit-and-fix.mjs`
3. **Seed Data:** Run seed data SQL for sample data with Indian defaults
4. **Verify:** Run `npm run verify-structure` or `npm run validate`

---

## 8. Key Files Reference

| File | Purpose |
|------|---------|
| `src/config/supabase.ts` | Supabase client initialization, `isSupabaseConfigured` check |
| `src/utils/simpleAuth.ts` | Auth wrapper — login, logout, session check, clearAuthState |
| `src/services/customerAuthService.ts` | Web Crypto PBKDF2 customer authentication & password reset tokens |
| `src/contexts/CompanyContext.tsx` | Multi-entity context provider, loads company settings |
| `src/services/invoiceService.ts` | Core service for invoices, customers, products, countries, company settings |
| `src/components/admin/SimpleAdminDashboard.tsx` | Admin shell with 11 collapsible sidebar navigation sections |
| `src/components/invoice/InvoiceManagement.tsx` | Core invoicing component with multi-currency grid view |
| `src/components/itsm/CustomerPortal.tsx` | Customer self-service ticket portal, invoice viewer, & CSAT survey |
| `src/components/itsm/AgentTriageDesk.tsx` | Support Triage Desk with 7 queue views & SLA stopwatch chips |
| `src/services/itsmTicketService.ts` | Support ticket CRUD, queue filters, & metrics |
| `src/services/itsmSlaService.ts` | Mon-Fri 09-18 business hours SLA stopwatch engine |
| `src/components/lead/OpportunityManagement.tsx` | Opportunity management UI (pipeline stages) |
| `src/services/leadFollowUpService.ts` | Follow-up task service (CRUD, Action Notes, overdue detection, alerts) |
| `src/services/leadActivityService.ts` | Activity service with unified timeline generation for leads/opportunities |
| `src/utils/taxUtils.ts` | Multi-country tax & banking field utilities (540+ lines) |
| `src/utils/leadEntityUtils.ts` | Entity prefix, tax label, validation for leads/opportunities |
| `src/components/hr/PolicyManagement.tsx` | Comprehensive HR Policy & SOP lifecycle management UI |
| `src/services/policyService.ts` | CRUD service for entity-filtered HR policies, version control, & acknowledgments |
| `src/components/hr/EmployeeDocumentManager.tsx` | Full employee document upload, verification status modal, & replacement manager |
| `src/services/employeeDocumentService.ts` | Storage bucket `employee-documents` upload, download, & DB CRUD |
| `src/services/roleService.ts` | CRUD service for RBAC roles, granular permissions, user assignments, & audit logs |
| `src/components/admin/roles/RoleManagement.tsx` | Comprehensive RBAC management UI with roles catalog, matrix & audit logs |
| `src/hooks/useRolePermissions.ts` | Dynamic permission check hook for React components (`can`, `hasAny`, `isAdmin`) |
| `src/types/role.ts` | Domain types for RBAC roles, permissions, modules, & user assignments |
| `src/data/jurisdictionPolicyTemplates.ts` | Country-specific default policy templates across legal jurisdictions (IN, IE, US, GB, AE, SG) |
| `src/utils/policyPDFGenerator.ts` | Branded PDF exporter for official HR policies and SOP documents |
| `src/contexts/ActionProgressContext.tsx` | Global context provider for action progress notifications |
| `src/utils/customerCodeUtils.ts` | Customer code auto-generation utility with country entity prefixing |
| `src/types/policy.ts` | Type definitions for HR policies, SOP sections, & acknowledgments |
| `netlify.toml` | Build config, redirects (SPA fallback), security headers, scheduled functions |

---

## 9. Critical Gotchas

1. **Supabase Configuration:** Features fail silently if `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` are missing — `isSupabaseConfigured` guards prevent writes
2. **RLS Policies:** Database operations fail without proper Row Level Security setup — run `scripts/rls-audit-and-fix.mjs` before production
3. **Invoice/Lead Numbers:** Auto-generated via Supabase RPC `get_next_lead_opportunity_number` — do NOT manually set invoice/lead/opportunity numbers
4. **Currency Codes:** Must match ISO standards in `countries` table (e.g., INR, EUR, USD)
5. **Authentication:** Admin features require valid Supabase session; `simpleAuth.isAuthenticated()` is checked in `SimpleAdminDashboard`
6. **Environment Variables:** `.env` is gitignored — always copy from `.env.example`
7. **SQL Files:** `.gitignore` ignores `/*.sql` at root — migrations must be in `database/migrations/`
8. **Markdown Files:** `.gitignore` ignores `/*.md` at root except: `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `ENVIRONMENT_VARIABLES_FIX.md`, and pattern-matched files (`PAYMENT_*.md`, `RECAPTCHA_*.md`, etc.)
9. **AdminLogin:** Two versions exist (`AdminLogin.tsx` and `AdminLogin_Fresh.tsx`) — `AdminLogin_Fresh.tsx` is the active one used in Router
10. **Multi-country fields:** Use `getCompanyTaxFields(countryId)` and `getCompanyBankingFields(countryId)` from `taxUtils.ts` rather than hardcoding field names
11. **PDF Generation:** Use ASCII-safe currency symbols in jsPDF (Helvetica font doesn't support Unicode symbols like ₹)
12. **`.claude` directory:** Contains Claude Code configuration that may have additional context
13. **Kilo configuration:** Uses `.kilo/command/*.md` for command definitions, `.kilo/agent/*.md` for agent definitions, `AGENTS.md` for agent instructions, `memory.md` for project memory

---

## 10. Reporting Pattern

All reporting components follow a consistent enterprise-grade pattern:
- Import `useCompanyContext` for entity filtering
- Import `ReportingCard`, `SimpleBarChart`, `DateRangeFilter`, and `ExportButton` for UI
- Direct Supabase queries (not through service layer) for analytics
- `companyId` used for entity filtering
- Date range filtering via `DateRangeFilter` component with presets (This Month, Last 3M, Last 6M, YTD, Custom)
- Period-over-period trend comparison on KPI cards
- Loading skeleton states via `loading` prop on `ReportingCard`
- CSV export via `ExportButton` (browser Blob API)
- Refresh button with `refreshKey` state pattern

**Shared infrastructure (`src/components/admin/reporting/`):**
- `DateRangeFilter.tsx` — reusable date range picker with preset buttons and custom date inputs
- `ExportButton.tsx` — CSV download trigger via Blob API
- `ReportingCard.tsx` — enhanced KPI card with trend %, subtitle, loading skeleton, invertTrend
- `SimpleBarChart.tsx` — reusable bar chart component

**Reporting components (enterprise-grade):**
- `ReportingHub.tsx` — unified landing page with executive KPI summary, 6 module cards with live metrics, business health scorecard (at `/admin/reporting`)
- `CustomerReporting.tsx` — revenue linkage via invoice join, acquisition trend, country segmentation, CSV export
- `LeadReporting.tsx` — full source breakdown (8 sources), monthly trend, stage funnel with drop-off %, stale leads count, date filter
- `OpportunityReporting.tsx` — weighted pipeline, stage velocity, win/loss monthly trend, top opportunities table, avg deal size
- `QuoteReporting.tsx` — acceptance/conversion rates, cycle time, expiry risk panel (7/14/30 days), issued vs accepted trend
- `InvoiceReporting.tsx` — real aging buckets from actual due dates, DSO metric, collection rate, revenue waterfall, currency breakdown
- `SubscriptionReporting.tsx` — MRR/ARR cards, churn rate, net new subscriptions, plan revenue table, upcoming renewals
- `HRAttendanceReporting.tsx` — attendance by department, monthly trend
- `HRLeaveReporting.tsx` — leave by type, department
- `HRCompensationReporting.tsx` — salary ranges, department averages, recent increments
- `HRPerformanceReporting.tsx` — performance metrics

---

## 11. HR Policy & SOP Management System Workflow

The **HR Policy & SOP Management System** provides enterprise-grade policy lifecycle management, jurisdiction-aware standard templates, digital employee acknowledgments, version tracking, and automated PDF exports.

### Architecture & Key Modules

1. **Policy Management Component (`src/components/hr/PolicyManagement.tsx`)**:
   - Tabbed UI for Policy List, Policy Details/Preview, Policy Form (Create/Edit), and Employee Acknowledgments Matrix.
   - Filtering by Company Entity (`useCompanyContext`), Category (Code of Conduct, Leave & Attendance, IT & Security, Health & Safety, Compensation, General), Jurisdiction (India, Ireland, USA, UK, UAE, Singapore), and Approval Status.
   - Interactive Rich Text Editor integration (`RichTextEditor.tsx` / TinyMCE) with structural JSONB section builders.

2. **Policy Service (`src/services/policyService.ts`)**:
   - `getPolicies(companyId, filters)` — fetches entity-filtered policies from Supabase PostgreSQL table `policies`.
   - `createPolicy`, `updatePolicy`, `deletePolicy` — full CRUD with version incrementing (`version`, `template_version`).
   - `acknowledgePolicy(policyId, employeeId)` & `getPolicyAcknowledgements(policyId)` — tracks digital signatures, employee IP addresses, timestamps, and version compliance.

3. **Jurisdiction Policy Templates (`src/data/jurisdictionPolicyTemplates.ts`)**:
   - Pre-configured policy templates tailored for specific legal jurisdictions:
     - **India (IN)**: POSH policy, Standing Orders, Shops & Establishments compliance, Provident Fund & Gratuity clauses.
     - **Ireland (IE)**: Organisation of Working Time Act compliance, Sick Leave Act 2022, GDPR data protection.
     - **United States (US)**: At-will employment disclaimers, FLSA overtime classification, FMLA leave provisions.
     - **UK (GB)**: Employment Rights Act 1996 compliance, Working Time Regulations 1998, Statutory Sick Pay (SSP).
     - **UAE (AE)**: UAE Labour Law (Federal Decree-Law No. 33 of 2021) compliance, End of Service Gratuity rules.
     - **Singapore (SG)**: Employment Act (Cap. 91) compliance, Central Provident Fund (CPF) regulations.

4. **Policy PDF Generator (`src/utils/policyPDFGenerator.ts`)**:
   - Generates multi-page, publication-ready policy PDFs applying company branding header (`PDFBrandingUtils.applyBranding`), table of contents, structured section numbering, disclaimer boxes, and signatory metadata blocks.

5. **Database Migration (`database/migrations/035_policy_sop_management.sql`)**:
   - Defines `policies` and `policy_acknowledgements` tables with Row Level Security (RLS) policies, JSONB section arrays, versioning timestamps, and audit logging support.

---

## 12. Deployment

- **Hosting:** Netlify with `netlify.toml` configuration
- **CI/CD:** GitHub Actions workflow (`.github/workflows/deploy.yml`) on push to `main`
- **SPA Fallback:** All routes redirect to `/index.html` (status 200)
- **Security Headers:** X-Frame-Options, X-XSS-Protection, CSP, HSTS, Referrer-Policy, Permissions-Policy
- **Scheduled Functions:** Password expiry check (daily 9 AM IST), subscription invoice generation (monthly)
- **Email API Redirect:** `/api/send-email` → `/.netlify/functions/send-email`

---

## 13. Finance Reports PDF & Multi-Country Financial Law Alignment (`/admin/finance`)

### Overview & Problem Statement
In `/admin/finance` (Reports tab), PDF preview and download previously suffered from severe alignment corruption:
- `contentWidth` was erroneously computed as `pageWidth - leftMargin - rightMargin`, which evaluated to `0mm` because `rightMargin` in `PDFBrandingUtils.getStandardDimensions()` is the right border X-coordinate (`195mm`).
- Right-aligned text positions were calculated as `pageWidth - rightMargin - 8`, which evaluated to `7mm` on the far-left edge, causing amounts, metrics, and totals to be severely cut off off the page and overlap left-aligned labels.
- The financial period and report layout were strictly hardcoded to Indian FY conventions (April–March) and lacked support for entity jurisdiction formats (e.g., Irish Financial Law).

### Architecture & Key Changes

1. **Finance Types Definition (`src/types/finance.ts`)**:
   - Centralizes types `FinancialSummary`, `FinancialHealth`, `FinancialTransaction`, `FinancialPeriod`, `ManualTransaction`, `CreateTransactionData`, `IncomeCategory`, and `FinanceReportPDFOptions`.
   - Extends type definitions with complete statutory tax reporting models:
     - **Indian GST (GSTR-3B):** `GSTReportSummary`, `GSTReportItem`, `GSTTable31Supplies`, `GSTTable4ITC`, `GSTTable61Payment`, `GSTReportPDFOptions`.
     - **Irish VAT (Revenue VAT 3):** `VATReportSummary`, `VATSaleItem`, `VATPurchaseItem`, `VATRateScheduleItem`, `VATStatisticalBoxes`, `VATReportPDFOptions`.
   - Re-exported from `src/services/financeService.ts` for clean backward compatibility.

2. **Dedicated Corporate PDF Generator (`src/utils/financeReportPDFGenerator.ts`)**:
   - **Corrected PDF Geometry:** Printable content width `contentWidth = rightMargin - leftMargin = 180mm` (15mm to 195mm), with right-aligned text anchored at `rightMargin - 5 = 190mm` and dividing rules spanning full 180mm.
   - **Safe Font Currency Formatting (`fmtPdfCurr`):** Uses ASCII/clean localized text formatting (`EUR 1,234.56` / `INR 1,23,456.00`) to prevent font corruption and garbled Unicode glyphs (e.g. `₹` rendering as `â‚¹` in standard jsPDF Helvetica).
   - **Multi-Page Handling & Footers:** Automatic page breaking, re-drawn transaction table headers, alternating row striping, running page numbers (`Page X of Y`), and statutory legal footnotes.

3. **Multi-Country Financial Law Formats**:
   - **Irish Entity (IRL):** Formats management accounts under the **Irish Companies Act 2014 & FRS 102**.
     - Title: **Profit and Loss Account**
     - Section Headers: *1. TURNOVER & OPERATING INCOME*, *2. CAPITAL INJECTIONS & EQUITY RESERVE*, *3. EXPENDITURE & OPERATING CHARGES*, *PROFIT / (LOSS) ON ORDINARY ACTIVITIES BEFORE TAXATION*.
     - Company Identifiers: CRO Number (Companies Registration Office, Section 151 Companies Act 2014) and VAT Number.
     - Period & Dates: Defaults to calendar year accounting periods (Jan 1 to Dec 31) and `en-IE` date formatting with EUR (`€`) currency.
     - Statutory Note: Cites Part 6 of the Companies Act 2014 and FRS 102 compliance.
   - **Indian Entity (IND):** Formats statutory financial statements under **Schedule III of the Companies Act, 2013 & Ind AS**.
     - Title: **Statement of Profit and Loss**
     - Section Headers: *I. REVENUE FROM OPERATIONS & OTHER INCOME*, *CAPITAL RECEIPTS & EQUITY CONTRIBUTION*, *II. EXPENSES & OPERATIONAL OUTFLOWS*, *III. PROFIT / (LOSS) BEFORE TAX (I - II)*.
     - Company Identifiers: CIN (Corporate Identity Number, Section 12(3)(c) Companies Act 2013), GSTIN, and PAN.
     - Period & Dates: Defaults to Indian Financial Year (April 1 to March 31) and `en-IN` date formatting with INR (`₹`) currency.
     - Statutory Note: Cites Schedule III of the Companies Act, 2013 and applicable Indian Accounting Standards (Ind AS).

4. **In-App PDF Preview (`DocumentPreviewModal`)**:
   - Integrated `DocumentPreviewModal` into `FinanceManagement.tsx` so clicking **Preview PDF** displays the generated PDF in an interactive in-app modal with zooming and download capabilities, preventing popup-blocker issues while retaining download as `Financial_Report_IRL_...pdf` or `Financial_Report_IND_...pdf`.

---

## 14. Statutory GST (India GSTR-3B) & VAT (Ireland VAT 3) Reporting System (`/admin/finance`)

### Overview & Architecture
Under `/admin/finance`, statutory tax reporting is implemented as an entity-adaptive separate tab that dynamically appears based on the active company context:
- **Indian Entity Selection:** Displays the **GST Reporting (GSTR-3B)** tab adhering to Indian Law (*Central Goods and Services Tax Act, 2017 & Rule 61(5)*).
- **Irish Entity Selection:** Displays the **VAT Reporting (VAT 3)** tab adhering to Irish Law (*Value-Added Tax Consolidation Act 2010 & Revenue Ireland VAT 3 format*).
- Both reports calculate statutory Intake, Outgoing, and Overall Due, provide on-screen statutory return tables and registers, and support official PDF preview and download.

### 1. Indian GST Reporting Engine (`financeService.getGSTReport`)
- **Intake (Output Tax Liability / Outward Supplies):**
  - Queries `invoices` and `manual_transactions` (`type = 'income'`) in the selected date range.
  - Determines place of supply and jurisdiction:
    - Intra-State (Customer state === Company state): Splits tax evenly into **Central Tax (CGST 50%)** and **State/UT Tax (SGST 50%)**.
    - Inter-State (Customer state !== Company state): Assigns 100% tax to **Integrated Tax (IGST)**.
    - Export / SEZ: Categorized under Table 3.1(b) Zero-Rated supplies.
  - Populates official **GSTR-3B Table 3.1** (3.1(a) Outward taxable supplies, 3.1(b) Zero-rated supplies, 3.1(c) Nil-rated/exempt, 3.1(d) Inward reverse charge).
- **Outgoing (Eligible Input Tax Credit / Inward Purchases):**
  - Queries `expenses` and `manual_transactions` (`type = 'expense'`).
  - Evaluates vendor GSTIN state code vs company state to categorize into Intra-State (CGST + SGST) or Inter-State (IGST).
  - Populates official **GSTR-3B Table 4** (Table 4(A)(5) All other ITC, Table 4(A)(2) Import of services, Table 4(B) ITC Reversed, Table 4(C) Net Eligible ITC).
- **Overall Due & Settlement (Table 6.1 Payment of Tax):**
  - Performs statutory cross-utilization of ITC against output tax liability per tax head (IGST, CGST, SGST).
  - If Output Tax > Net ITC: Computes **Net Tax Payable in Cash** via Electronic Cash Ledger.
  - If Net ITC > Output Tax: Computes **Net ITC Balance Carried Forward** via Electronic Credit Ledger.
  - Computes statutory filing deadline: **20th of the subsequent month**.
- **Dedicated GSTR-3B PDF Generator (`src/utils/gstReportPDFGenerator.ts`):**
  - Produces official Form GSTR-3B summary tax return PDF with Table 3.1, Table 4, Table 6.1, Outward Invoices Register (Schedule A), Inward Purchase Vouchers Register (Schedule B), and legal verification statement under the Central Goods and Services Tax Act, 2017.

### 2. Irish VAT Reporting Engine (`financeService.getVATReport`)
- **Intake (Box T1 - VAT on Sales / Outward Turnover):**
  - Queries `invoices` and `manual_transactions` (`type = 'income'`).
  - Evaluates customer country code (IE vs EU member state vs Non-EU export).
  - Categorizes turnover and VAT into statutory rate bands:
    - **Standard Rate (23%):** Standard supplies of professional consulting and goods.
    - **Reduced Rate (13.5%):** Properties and applicable reduced services.
    - **Second Reduced Rate (9%):** Hospitality, printed matter/ebooks.
    - **Zero-Rated (0%):** Intra-EU qualifying supplies (s.56) and non-EU exports.
    - **Exempt:** Statutory exempt turnover.
  - Output VAT on sales constitutes **Box T1**.
- **Outgoing (Box T2 - VAT on Purchases / Allowable Deductible Input VAT):**
  - Queries business expenses and inward purchases.
  - Computes allowable input VAT deductible for business purposes under Section 59 of the Value-Added Tax Consolidation Act 2010 as **Box T2**.
- **Overall Due & Settlement (Box T3 / Box T4):**
  - **Box T3 (Net VAT Payable to Revenue):** Declared when Box T1 > Box T2 (`T1 - T2`). Remittance due via Revenue Online Service (ROS).
  - **Box T4 (Net VAT Repayable by Revenue):** Declared when Box T2 > Box T1 (`T2 - T1`). Repayment claimable from Revenue Commissioners under s.99.
  - Computes filing deadlines: **19th of the following month (paper)** and **23rd of the following month (ROS online)**.
- **Intra-EU Statistical Declarations:**
  - **Box E1:** Intra-EU Dispatches of Goods.
  - **Box E2:** Intra-EU Arrivals of Goods.
  - **Box ES1:** Intra-EU Supplies of Services (VIES declaration).
  - **Box ES2:** Intra-EU Purchases of Services (Reverse Charge).
- **Dedicated Revenue VAT 3 PDF Generator (`src/utils/vatReportPDFGenerator.ts`):**
  - Produces official Revenue Ireland Form VAT 3 return PDF with Boxes T1..T4, E1..ES2, VAT Rate Analysis Schedule, Outward Invoices Audit Trail, Inward Deductible Purchases Audit Trail, and legal declaration under the Value-Added Tax Consolidation Act 2010.
- **Database Schema & PostgREST 42703 Column Fix (`column customers_1.vat_number does not exist`):**
  - Fixed Supabase PostgREST query in `financeService.getIrishVAT3Report`: replaced non-existent `vat_number` column in `customers(...)` select with `gstin`, which is the universal multi-country tax registration column used across the KDADKS codebase for customers (storing VAT Numbers in IE/UK/EU, GSTIN in India, EIN in USA).
  - Mapped customer VAT Number safely in sales items: `vat_number: cust?.vat_number || cust?.gstin || undefined`.
  - Updated `Customer` interface in `src/types/invoice.ts` with optional `vat_number?: string;` and `cro_number?: string;`.
  - Added migration `database/migrations/045_add_vat_cro_to_customers.sql` for optional future dedicated VAT/CRO column additions to `public.customers`.
  - Hardened Irish company settings lookup in `getIrishVAT3Report` to use `country:countries(*)` with safe in-memory fallback evaluation instead of querying an unindexed/non-existent `country_code` column on `company_settings`.
- **Database Schema & PostgREST 42703 Fix (`column company_settings.country_code does not exist`):**
  - **Root Cause:** PostgREST query `SELECT id, is_default, country_code FROM company_settings WHERE is_active = $1` was failing with SQLSTATE 42703 because `company_settings` does not possess a `country_code` column (it uses `country_id` referencing the `countries` relation).
  - **Remediation in `src/services/expenseService.ts`:**
    - Updated `getExpenses`, `createExpense`, and `getExpenseStats` to query `.select('id, is_default, country:countries(code)')`.
    - Added entity country resolution checking `country.code` (e.g. `'IN'` or `'IND'`), handles both array and object formats from PostgREST joins, and checks `is_default`.
  - **Remediation in `src/services/financeService.ts`:**
    - Updated `getIndianCompanyId()` to query `.select('id, is_default, country:countries(code)')` and safely extract `country.code`.
    - Replaced `country:country_id(*)` with `country:countries(*)` in `getGSTReport()` and `getVATReport()` company settings lookup.
    - Replaced `country:country_id (code, name)` with `country:countries (code, name)` in invoice customers join.

### 3. UI Tab Navigation, Dedicated Routes & Sidebar Integration (`FinanceManagement.tsx` & `SimpleAdminDashboard.tsx`)
- **Dedicated Statutory Routes:**
  - GST Reporting: `/admin/finance/gst` and shortcut `/admin/gst`.
  - VAT Reporting: `/admin/finance/vat` and shortcut `/admin/vat`.
  - General Finance: `/admin/finance`.
- **Sidebar Integration:**
  - Displays dynamic entry under `Finance` section in `SimpleAdminDashboard.tsx`:
    - Shows **GST Return (GSTR-3B)** (`/admin/finance/gst`) for Indian entities.
    - Shows **VAT Return (VAT 3)** (`/admin/finance/vat`) for Irish entities.
- **Bi-directional Routing & State Synchronization:**
  - Accessing the route directly via browser URL bar mounts `FinanceManagement` with the corresponding statutory return tab active (`initialTab="gst"` or `initialTab="vat"`).
  - Clicking tabs inside `FinanceManagement` invokes `handleTabChange` which pushes the corresponding route (`/admin/finance/gst`, `/admin/finance/vat`, or `/admin/finance`) into `window.history`, synchronizing the URL.
  - Switching company context across jurisdictions while on a statutory tax route automatically redirects between `/admin/finance/gst` and `/admin/finance/vat` via `navigate(..., { replace: true })`.
- Tab bar dynamically adapts:
  - If `isIrishEntity`: Renders `Dashboard`, `All Transactions`, `P&L Reports (Irish Law)`, and `VAT Reporting (VAT 3)`.
  - If `!isIrishEntity`: Renders `Dashboard`, `All Transactions`, `P&L Reports (Indian Law)`, and `GST Reporting (GSTR-3B)`.
- Sub-tab toggling inside the tax views allows switching between Statutory Return Tables and itemized Transaction Registers with full audit transparency.
- **Preview & Download Modals:** Fully connected to `DocumentPreviewModal` with in-app zooming, vector rendering, and direct download.

### 4. PDF Branding Header & Footer Margin Overlap Elimination
- **Root Cause of Text Overlap:** In `financeReportPDFGenerator.ts`, `gstReportPDFGenerator.ts`, and `vatReportPDFGenerator.ts`, page number text was originally rendered at fixed vertical positions (`pageHeight - 7mm` = ~290mm). When custom company branding footer images were rendered (`footer_image_data`), the footer image typically spanned from `~265mm-272mm` down to `297mm`, resulting in the page number text overlapping directly on the footer image graphics.
- **Solution (`pdfBrandingUtils.ts`):**
  - Updated `PDFBrandingUtils.addFooterImage` and `PDFBrandingUtils.applyBranding` to calculate and return `footerStartY` (`footerY`).
  - Generators dynamically position page numbers at `brandingResult.footerStartY ? brandingResult.footerStartY - 3 : pageHeight - 8`.
  - Content bottom margins are bounded to `(pageHeight - brandingResult.footerStartY) + 8` when a footer image is present, guaranteeing complete separation between tabular content, page number captions, and branding imagery across all PDF outputs.

### 5. Income Tax Split & Statutory Tax Reporting Alignment (`/admin/finance`, `/admin/finance/gst`, `/admin/finance/vat`)
- **Root Cause Analysis:**
  1. In `financeService.getIncomeData` and `getIncomeDataFallback`, invoice payments were recording `tax_amount: 0` and setting `net_amount: actualAmount` (which included tax). Consequently, `getFinancialSummary` summed `net_amount` into `invoiceIncome`, inflating revenue with output tax and distorting P&L net profit margins.
  2. On `/admin/finance`, there was no display of tax amounts collected on sales, and the "All Transactions" table only rendered a single `Amount` column displaying gross values.
  3. In `getGSTReport` and `getVATReport`, the statutory queries were strictly filtering by `invoice_date` within the selected period. Any invoices paid within the period (via `payments.payment_date`) whose issuance dates fell outside the period were omitted, leading to ₹0.00 / €0.00 tax outputs on `/admin/finance/gst` and `/admin/finance/vat`.
  4. If `tax_amount` on an invoice record was missing/null or 0 despite `total_amount > subtotal`, tax fell back to 0 instead of deriving the tax from line totals or `total_amount - subtotal`.
- **Key Enhancements Implemented:**
  1. **Accurate Net Revenue & Tax Split (`financeService.getIncomeData` & `getIncomeDataFallback`):**
     - Extracts `totalInv`, `taxInv`, and `subtotalInv` for each invoice. If `taxInv` is 0 but `totalInv > subtotalInv`, it calculates the tax difference.
     - For full payments, assigns exact `taxInv` and `subtotalInv`. For partial payments, computes proportional tax and net revenue.
     - Sets `gross_amount: actualAmount`, `tax_amount: actualTax`, and `net_amount: actualNet`.
  2. **Statutory P&L Summary & Tax Liabilities (`financeService.getFinancialSummary`):**
     - Computes true net revenue for `invoiceIncome` and `totalIncome`.
     - Separates `invoiceTax`, `manualTax`, and `totalTax` into `summary.income.tax`.
     - Calculates gross cash inflow (`summary.income.gross`), expense tax/ITC (`summary.expenses.tax`), and `taxLiability: { outputTax, inputTax, netTaxPayable }`.
     - Directs cash flow inflow to `grossIncome` while keeping P&L `netProfit` strictly based on Net Revenue.
  3. **GST & VAT Reporting Alignment (`getGSTReport` & `getVATReport`):**
     - Captures invoices with `invoice_date` in range AND invoices with payments received in range (`payment_date`), deduplicated by invoice ID.
     - Implements multi-tier tax fallback: `inr_tax_amount || tax_amount || (total - subtotal) || line_items.tax_amount || (line_total * tax_rate)`.
     - Evaluates expenses by both `expense_date` and `payment_date` to ensure eligible ITC is fully accounted for.
     - Hardened entity filtering across Indian and Irish companies.
  4. **Dashboard & UI Enhancements (`FinanceManagement.tsx`):**
     - **Period Summary Cards:** Upgraded to 5 cards: Period Income (Net), Tax Collected (GST/VAT) with Net Due subtext, Period Expenses, Net Profit (P&L), and MoM Growth.
     - **Income Breakdown Card:** Renders Net revenue items, a dedicated "Tax Collected (GST/VAT)" row, Total Net Revenue, and Gross Operating Inflow.
     - **All Transactions Table:** Expanded to 8 columns: `Date`, `Reference`, `Description`, `Type`, `Source`, `Net Amount`, `Tax`, and `Gross Total`.
     - **P&L Statement:** Explicitly displays Revenue from Operations (Net of Tax), Statutory Tax Collected, and Gross Operating Inflow.
     - **PDF Reports:** Updated `financeReportPDFGenerator.ts` to disclose statutory tax collected and gross cash inflow.

---

*This file is maintained by the Kilo agent. When implementing new features or modifying existing code, update this file to reflect changes to architecture, patterns, or file structure.*

### 6. Independent eSign API (`services/esign-api/`)
- `services/esign-api/schema.sql` provides a standalone, consolidated PostgreSQL schema for fresh eSign database setup.
- Option A is adopted: the live eSign schema and API use hosted SES via DocuSeal. AES credential and remote-signing columns/attempt tables are excluded from the standalone schema and removed by migration `005_ses_hosted_signing.sql`; AES would require a separate qualified-provider implementation.
- The eSign schema now includes source typed references, active-status uniqueness, provider event idempotency, signer-provider mapping, lifecycle/retention fields, completion/outbox tables, hash-chain serialization support, transition guards, audit immutability, and command-specific RLS. Migrations `006_hardening.sql` through `008_runtime_workflow.sql` harden and reconcile existing databases; `esign_app` must use `NOBYPASSRLS` through the transaction-mode pooler.
- Migration `007_applied_hardening_reconcile.sql` reconciles the already-applied hardening state. SES is fixed explicitly, hosted signers use `PENDING/OPENED/SIGNED/DECLINED`, provider submitter IDs are mapped, provider events and audit dedupe keys are supported, and audit chains use a fixed 64-zero genesis hash.
- The eSign API and scheduled worker run in Supabase Edge Functions; framework-agnostic routing and domain logic live in `services/esign-api/src/core.js` (`createEsignHandler`, `mapDocusealSubmission`, `refreshDocusealStatus`). `supabase/functions/esign-api/index.ts` parses standard Web `Request` bodies (`json`/`formData`/raw webhook) and calls `createEsignHandler` directly without `Express` or `serverless-http` (avoiding Deno Node-stream completion hangs) while attaching CORS and security headers to every response; `services/esign-api/src/app.js` wraps the same `createEsignHandler` in Express for Node tests and standalone Node hosting. `supabase/functions/_shared/postgres.ts` uses `npm:postgres@3.4.7` (`prepare: false`, `connect_timeout: 5`, `max: 3`) over the transaction-mode pooler as `esign_app`. The runtime no longer calls CSC or DSS. Netlify continues to issue short-lived JWTs, send invitations, and deliver CRM outbox events.
- The eSign Edge Function (`supabase/functions/esign-api/index.ts`) strips both `/functions/v1/esign-api` and `/esign-api` (the gateway-stripped runtime pathname) before dispatching to `createEsignHandler`, answers allowed CORS preflights before initializing storage/database dependencies, and preserves CORS headers on all responses and errors.
- The eSign API logs start/completion timings for request conversion, runtime initialization, request handling, the health database query, and contract status lookup/database/provider stages to diagnose Edge Function timeouts without logging credentials or request data. `mapDocusealSubmission` accepts DocuSeal `awaiting` and `expired` statuses, computes `signingUrls` by `SEQUENTIAL`/`PARALLEL` signing-order eligibility (rather than `sent_at`, since `send_email: false` is used), and persists `provider_reference` safely on mapping errors so submissions cannot be orphaned in `SUBMITTING`. `POST /documents/:id/send` also honors document-type `requireEmail2fa`, `expiresAt`, and `idempotencyKey`.
- `netlify/functions/esign-invite.js` trims `signer_name` and `contract_title` before verifying against eSign status (matching backend trimming) and uses a 35s status-lookup timeout; `SendContractForSignatureModal.tsx` stabilizes `onSuccess` via a ref and trims contract title/party names.
- Internal API requests require short-lived trusted-backend JWTs with configured issuer/audience, actor UUID, and tenant UUID. PostgreSQL transactions set tenant context and rely on forced RLS.
- `src/documentTypes.js` is the authoritative `CONTRACT`/`QUOTE` registry for signer roles, mode, expiry, retention, email 2FA, and required permission. `POST /signing-requests/upload-url` issues a one-time signed Storage upload, then `POST /signing-requests` validates/hashes the stored PDF, inserts document/request/signers and initial audit in one transaction, and submits to DocuSeal.
- Original PDFs are uploaded directly to a private Supabase Storage bucket, validated to 25 MB, and SHA-256 hashed. `createEsignRuntime()` in `supabase/functions/_shared/esign-runtime.ts` exposes `supabaseAdmin.storage` as `runtime.storage` (so `storage.from(bucket)` invokes Supabase Storage rather than PostgREST table queries), creates a missing private PDF-only bucket on startup, and rejects public buckets. Completed PDFs are hashed/stored privately; the API verifies them and returns a short-lived signed download URL.
- Admin → Contracts offers a signature action that generates a separate signing PDF linked to the contract UUID; normal PDF generation remains unchanged. Party A (`CompanySigner`) defaults to the selected company entity's `company_name` and `email` from `CompanySettings` (editable in the modal) and signs first; Party B becomes eligible for its signing link only after Party A completes signing. Admin → Quotes similarly sends the quote to its customer.
- `src/services/esignService.ts` annotates rejected network requests with their eSign stage (authorization, Edge API method/path, private Storage upload, or invitation) without logging tokens, signed URLs, or request bodies; HTTP requests time out after 45 seconds to allow the DocuSeal API's 30-second request deadline, and the contract signing modal offers an in-place retry after status lookup failures.
- On completed status, the API stores the signed PDF and hash in the private eSign storage/database; the Admin flow also marks both parties signed and the existing contract active.
- DocuSeal API requests use `X-Auth-Token`. Submission sends disable provider invitation emails and return eligible signer URLs only to the trusted backend; sequential workflows expose only signers DocuSeal has made eligible. These capability URLs are never stored in the audit log. Netlify verifies the exact signer/link against eSign status before sending email.
- PDF signatures use DocuSeal text tags whose roles match each signer role, e.g. `{{Signature;role=Signer1;type=signature}}`. Roles default to `Signer1`, `Signer2`, etc. Sequential and parallel signing map to DocuSeal's `preserved` and `random` order settings.
- Ambiguous create-submission errors mark the local request `UNKNOWN` to prevent automatic duplicate submissions. The `esign-worker` Edge Function is invoked every minute through `pg_cron` + `pg_net` and reconciles stale requests and pending outbox work. The webhook accepts callbacks only as triggers to re-fetch authoritative DocuSeal status (extracting `data.submission.id` / `data.submission_id` for `form.*` events and `data.id` for `submission.*` events) and requires the configured `X-Esign-Webhook-Secret` header. Completion writes an outbox event delivered with HMAC/retry handling to the Netlify CRM callback.
- DocuSeal completion is not an independent cryptographic/legal assessment by this service and must not be presented as proof of AES/QES or compliance in India and the EU.
- `DOCUSEAL_API_BASE_URL` defaults to `https://api.docuseal.com`; `DOCUSEAL_API_KEY` is a Supabase Edge Function secret. `ESIGN_STORAGE_SECRET_KEY` is server-only and is used by the Edge runtime for private Storage operations. Netlify `ESIGN_API_BASE_URL` must point to `https://<project-ref>.supabase.co/functions/v1/esign-api`.
- Migrations are append-only. `002_csc_remote_signing.sql` remains historical migration history; `003_docuseal_submissions.sql` adds the in-flight/unknown submission states and unique provider reference; `009_registry_rls_policies.sql` adds explicit `esign_app` RLS policies for `esign.tenant_registry` and `esign.provider_reference_map` so enabled RLS on those tables does not block `INSERT`/`SELECT`.
- Supabase Edge Function sources live under `supabase/functions/`; `supabase/config.toml` disables gateway JWT verification so the API can validate its own short-lived JWT and the webhook/worker can validate their dedicated secrets. `supabase/functions/tsconfig.json` and `supabase/functions/types.d.ts` provide IDE TypeScript types for `Deno` and `npm:` imports without affecting Deno bundling. `services/esign-api/scripts/schedule-worker.sql` schedules the worker; its URL, publishable key, and worker secret must first be stored in Vault. Do not commit credentials.
- Service tests run with `npm test` and mock DocuSeal. `test.md` covers signed upload/download URLs, registry-backed contract/quote flows, owner-first signing, tenant isolation, webhook deduplication, outbox retry, and cleanup. The Edge Functions have not been deployed or run against a live Supabase project in this session.
- Provider research before the DocuSeal switch: CodeB's public CSC v2 documentation describes software-backed self-signed credentials and disclaims advanced/QES status; Cleverbase's CSC service was only a partner-access candidate, with Indian nationality/onboarding eligibility unconfirmed. These providers are not part of the current runtime.
