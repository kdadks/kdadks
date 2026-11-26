import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Plus,
  Edit,
  Trash2,
  RefreshCw,
  Package,
  Users,
  Calendar,
  ChevronDown,
  CheckCircle,
  XCircle,
  PauseCircle,
  AlertCircle,
  Receipt,
  Bell,
  X,
  FileText,
  Copy,
} from 'lucide-react';
import { supabase } from '../../config/supabase';
import { subscriptionService } from '../../services/subscriptionService';
import { invoiceService } from '../../services/invoiceService';
import { useToast } from '../ui/ToastProvider';
import { useCompanyContext } from '../../contexts/CompanyContext';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { useActionProgress } from '../../contexts/ActionProgressContext';
import ConfirmDialog from '../ui/ConfirmDialog';
import { formatCustomerOption, getPrimaryCustomerId } from '../../utils/customerCodeUtils';
import { formatCurrencyWithSymbol } from '../../utils/currencyConverter';
import type {
  SubscriptionPlan,
  CustomerSubscription,
  CreateSubscriptionPlanData,
  CreateCustomerSubscriptionData,
} from '../../types/subscription';
import type { Customer } from '../../types/invoice';

type ActiveTab = 'plans' | 'subscriptions';

const PLAN_TYPES = ['basic', 'premium', 'tiered', 'add-on'] as const;
const CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'AUD', 'SGD', 'AED'];

const statusIcon = (status: CustomerSubscription['status']) => {
  switch (status) {
    case 'draft':    return <FileText className="w-4 h-4 text-slate-500" />;
    case 'active':   return <CheckCircle className="w-4 h-4 text-green-500" />;
    case 'paused':   return <PauseCircle className="w-4 h-4 text-yellow-500" />;
    case 'cancelled': return <XCircle className="w-4 h-4 text-red-500" />;
    case 'expired':  return <AlertCircle className="w-4 h-4 text-gray-400" />;
  }
};

const statusBadge = (status: CustomerSubscription['status']) => {
  const map = {
    draft:     'bg-slate-100 text-slate-700 border border-slate-200',
    active:    'bg-green-100 text-green-800',
    paused:    'bg-yellow-100 text-yellow-800',
    cancelled: 'bg-red-100 text-red-800',
    expired:   'bg-gray-100 text-gray-600',
  };
  return map[status] ?? 'bg-gray-100 text-gray-600';
};

const emptyPlanForm = (): CreateSubscriptionPlanData => ({
  name: '',
  description: '',
  price: 0,
  currency_code: 'INR',
  billing_interval: 'monthly',
  plan_type: 'basic',
});

const emptySubForm = (): CreateCustomerSubscriptionData => ({
  customer_id: '',
  plan_id: '',
  start_date: new Date().toISOString().split('T')[0],
  end_date: '',
  notes: '',
  status: 'active',
});

interface EditSubForm {
  plan_id: string;
  end_date: string;
  notes: string;
  next_billing_date: string;
}

// ── Fixed-position portal dropdown (escapes overflow-hidden and sticky stacking contexts) ────
interface DropdownPos { top: number; right: number }

const ActionMenu: React.FC<{
  sub: CustomerSubscription;
  onStatusChange: (sub: CustomerSubscription, status: CustomerSubscription['status']) => void;
  onEdit: (sub: CustomerSubscription) => void;
  onGenerateInvoice: (sub: CustomerSubscription) => void;
  onClone: (sub: CustomerSubscription) => void;
  onDeleteDraft: (sub: CustomerSubscription) => void;
}> = ({ sub, onStatusChange, onEdit, onGenerateInvoice, onClone, onDeleteDraft }) => {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<DropdownPos>({ top: 0, right: 0 });

  const updatePosition = useCallback(() => {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const calculatedRight = window.innerWidth - rect.right;
      const safeRight = Math.max(16, Math.min(calculatedRight, window.innerWidth - 200));
      const menuHeight = 220;
      const openUpwards = rect.bottom + menuHeight > window.innerHeight && rect.top > menuHeight;
      const top = openUpwards ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4;
      setPos({
        top,
        right: safeRight,
      });
    }
  }, []);

  const openMenu = () => {
    updatePosition();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleScrollOrResize = () => {
      setOpen(false);
    };
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  const isPlanInactive = Boolean(sub.plan && !sub.plan.is_active);

  const allOptions: { label: string; status: CustomerSubscription['status']; disabled?: boolean; tooltip?: string }[] = [
    {
      label: 'Set Active',
      status: 'active',
      disabled: isPlanInactive,
      tooltip: isPlanInactive ? 'Cannot activate: linked subscription plan is deactivated' : undefined,
    },
    { label: 'Save as Draft', status: 'draft' },
    { label: 'Pause',        status: 'paused' },
    { label: 'Cancel',       status: 'cancelled' },
    { label: 'Mark Expired', status: 'expired' },
  ];
  const statusOptions = allOptions.filter(o => o.status !== sub.status);

  return (
    <div className="inline-block">
      <button
        ref={btnRef}
        onClick={openMenu}
        className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 px-2 py-1 rounded border border-gray-200 hover:bg-gray-50"
      >
        Actions <ChevronDown className="w-3 h-3" />
      </button>

      {open &&
        createPortal(
          <>
            {/* backdrop */}
            <div className="fixed inset-0 z-[9998]" onClick={() => setOpen(false)} />
            {/* menu — rendered via portal to document.body so it escapes table stacking contexts and sticky cells */}
            <div
              style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 9999 }}
              className="w-48 bg-white rounded-lg shadow-xl border border-gray-200 py-1"
            >
              <button
                onClick={() => { setOpen(false); onEdit(sub); }}
                className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50"
              >
                <Edit className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                onClick={() => { setOpen(false); onClone(sub); }}
                className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm text-indigo-600 hover:bg-indigo-50"
              >
                <Copy className="w-3.5 h-3.5" /> Clone as Draft
              </button>
              {sub.status === 'active' && (
                <button
                  onClick={() => { setOpen(false); onGenerateInvoice(sub); }}
                  className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm text-green-600 hover:bg-green-50"
                >
                  <FileText className="w-3.5 h-3.5" /> Generate Draft Invoice
                </button>
              )}
              {sub.status === 'draft' && (
                <button
                  onClick={() => { setOpen(false); onDeleteDraft(sub); }}
                  className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Draft
                </button>
              )}
              <div className="border-t border-gray-100 my-1" />
              {statusOptions.map(o => (
                <button
                  key={o.status}
                  disabled={o.disabled}
                  title={o.tooltip}
                  onClick={() => {
                    if (o.disabled) return;
                    setOpen(false);
                    onStatusChange(sub, o.status);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-sm ${
                    o.disabled
                      ? 'text-gray-400 cursor-not-allowed bg-gray-50'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {o.label} {o.disabled ? '(Plan Inactive)' : ''}
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
};

// ── Expiry warning banner ────────────────────────────────────────────────────
const ExpiryBanner: React.FC<{ expiring: CustomerSubscription[]; onDismiss: () => void }> = ({
  expiring,
  onDismiss,
}) => {
  if (expiring.length === 0) return null;
  return (
    <div className="mb-4 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Bell className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-800">
              {expiring.length} subscription{expiring.length > 1 ? 's' : ''} expiring within 30 days
            </p>
            <ul className="mt-1 space-y-0.5">
              {expiring.map(s => {
                const daysLeft = Math.ceil(
                  (new Date(s.end_date!).getTime() - Date.now()) / 86_400_000,
                );
                return (
                  <li key={s.id} className="text-xs text-amber-700">
                    <strong>{s.customer?.company_name || s.customer?.contact_person}</strong>
                    {' — '}{s.plan?.name}
                    {' — expires in '}<strong>{daysLeft} day{daysLeft !== 1 ? 's' : ''}</strong>
                    {' ('}{new Date(s.end_date!).toLocaleDateString()}{')'}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <button onClick={onDismiss} className="text-amber-500 hover:text-amber-700 flex-shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

// ── Main component ───────────────────────────────────────────────────────────
interface SubscriptionManagementProps {
  onBackToDashboard?: () => void;
}

const SubscriptionManagement: React.FC<SubscriptionManagementProps> = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { selectedCompany, companies } = useCompanyContext();
  const [activeTab, setActiveTab] = useState<ActiveTab>('plans');
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<CustomerSubscription[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  // Plan form
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [planForm, setPlanForm] = useState<CreateSubscriptionPlanData>(emptyPlanForm());
  const [planSaving, setPlanSaving] = useState(false);

  // Create subscription form
  const [showSubModal, setShowSubModal] = useState(false);
  const [subForm, setSubForm] = useState<CreateCustomerSubscriptionData>(emptySubForm());
  const [subSaving, setSubSaving] = useState(false);

  // Edit subscription form
  const [showEditSubModal, setShowEditSubModal] = useState(false);
  const [editingSubscription, setEditingSubscription] = useState<CustomerSubscription | null>(null);
  const [editSubForm, setEditSubForm] = useState<EditSubForm>({
    plan_id: '', end_date: '', notes: '', next_billing_date: '',
  });
  const [editSubSaving, setEditSubSaving] = useState(false);

  // Filter & expiry banner
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [expiryDismissed, setExpiryDismissed] = useState(false);

  const { showSuccess, showError } = useToast();
  const { confirm, dialogProps } = useConfirmDialog();
  const { startAction, endAction } = useActionProgress();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const entityFilter = selectedCompany?.id ? { company_settings_id: selectedCompany.id } : undefined;
      const [plansData, subsData, customersResult] = await Promise.all([
        subscriptionService.getPlans(true, selectedCompany?.id),
        subscriptionService.getSubscriptions(
          statusFilter !== 'all'
            ? { status: statusFilter as CustomerSubscription['status'], company_settings_id: selectedCompany?.id }
            : { company_settings_id: selectedCompany?.id },
        ),
        invoiceService.getCustomers(entityFilter, 1, 500),
      ]);
      setPlans(plansData);
      setSubscriptions(subsData);
      setCustomers(customersResult.data || []);
      setExpiryDismissed(false);
    } catch {
      showError('Failed to load subscription data');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, selectedCompany]);

  useEffect(() => { loadData(); }, [loadData]);

  // Expiry warning: active subs with end_date within 30 days
  const expiringSoon = expiryDismissed
    ? []
    : subscriptionService.getExpiringSoon(subscriptions);

  // ── Tab Navigation ─────────────────────────────────────────────────────────

  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'plans') {
      navigate('/admin/subscriptions/plans');
    } else {
      navigate('/admin/subscriptions/subscriptions');
    }
  };

  // ── Plan handlers ──────────────────────────────────────────────────────────

  const openCreatePlan = (shouldNavigate = true) => {
    setEditingPlan(null);
    setPlanForm(emptyPlanForm());
    setShowPlanModal(true);
    if (shouldNavigate && !location.pathname.includes('/plans/create') && !location.pathname.includes('/plan/create')) {
      navigate('/admin/subscriptions/plans/create');
    }
  };

  const openEditPlan = (plan: SubscriptionPlan, shouldNavigate = true) => {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      description: plan.description || '',
      price: plan.price,
      currency_code: plan.currency_code,
      billing_interval: plan.billing_interval,
      plan_type: plan.plan_type,
    });
    setShowPlanModal(true);
    if (shouldNavigate && !location.pathname.includes(`/plans/edit/${plan.id}`) && !location.pathname.includes(`/plan/edit/${plan.id}`)) {
      navigate(`/admin/subscriptions/plans/edit/${plan.id}`);
    }
  };

  const closePlanModal = () => {
    setShowPlanModal(false);
    setEditingPlan(null);
    if (
      location.pathname.includes('/plans/create') ||
      location.pathname.includes('/plans/edit') ||
      location.pathname.includes('/plan/create') ||
      location.pathname.includes('/plan/edit')
    ) {
      navigate('/admin/subscriptions/plans');
    }
  };

  const savePlan = async () => {
    if (!planForm.name.trim()) { showError('Plan name is required'); return; }
    if (planForm.price <= 0) { showError('Price must be greater than 0'); return; }
    setPlanSaving(true);
    try {
      if (editingPlan) {
        await subscriptionService.updatePlan(editingPlan.id, planForm);
        showSuccess('Plan updated');
      } else {
        await subscriptionService.createPlan({
          ...planForm,
          company_settings_id: selectedCompany?.id,
        });
        showSuccess('Plan created');
      }
      closePlanModal();
      loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save plan');
    } finally {
      setPlanSaving(false);
    }
  };

  const deactivatePlan = async (plan: SubscriptionPlan) => {
    const confirmed = await confirm({
      title: 'Deactivate Plan',
      message: `Deactivate "${plan.name}"? All linked active subscriptions will also be deactivated.`,
      confirmText: 'Deactivate',
      cancelText: 'Cancel',
      type: 'warning',
    });
    if (!confirmed) return;
    startAction('Deactivating plan and linked subscriptions…');
    try {
      await subscriptionService.deactivatePlan(plan.id);
      showSuccess('Plan and linked subscriptions deactivated');
      loadData();
    } catch { showError('Failed to deactivate plan'); }
    finally { endAction(); }
  };

  const reactivatePlan = async (plan: SubscriptionPlan) => {
    startAction('Reactivating plan…');
    try {
      await supabase
        .from('subscription_plans')
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq('id', plan.id);
      showSuccess('Plan reactivated');
      loadData();
    } catch { showError('Failed to reactivate plan'); }
    finally { endAction(); }
  };

  // ── Create subscription handler ────────────────────────────────────────────

  const openCreateSub = (shouldNavigate = true, defaultCustomerId?: string) => {
    setSubForm({
      ...emptySubForm(),
      customer_id: defaultCustomerId || '',
    });
    setShowSubModal(true);
    if (shouldNavigate && !location.pathname.endsWith('/create')) {
      navigate('/admin/subscriptions/create');
    }
  };

  const closeSubModal = () => {
    setShowSubModal(false);
    if (location.pathname.includes('/create')) {
      navigate('/admin/subscriptions/subscriptions');
    }
  };

  const saveSub = async () => {
    if (!subForm.customer_id) { showError('Please select a customer'); return; }
    if (!subForm.plan_id) { showError('Please select a plan'); return; }
    if (!subForm.start_date) { showError('Start date is required'); return; }
    setSubSaving(true);
    try {
      await subscriptionService.createSubscription({
        ...subForm,
        company_settings_id: selectedCompany?.id,
      });
      showSuccess('Subscription created');
      closeSubModal();
      loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to create subscription');
    } finally {
      setSubSaving(false);
    }
  };

  // ── Edit subscription handler ──────────────────────────────────────────────

  const openEditSub = (sub: CustomerSubscription, shouldNavigate = true) => {
    setEditingSubscription(sub);
    setEditSubForm({
      plan_id: sub.plan_id,
      end_date: sub.end_date || '',
      notes: sub.notes || '',
      next_billing_date: sub.next_billing_date,
    });
    setShowEditSubModal(true);
    if (shouldNavigate && !location.pathname.includes(`/subscriptions/edit/${sub.id}`) && !location.pathname.includes(`/admin/subscriptions/edit/${sub.id}`)) {
      navigate(`/admin/subscriptions/edit/${sub.id}`);
    }
  };

  const closeEditSubModal = () => {
    setShowEditSubModal(false);
    setEditingSubscription(null);
    if (location.pathname.includes('/edit/')) {
      navigate('/admin/subscriptions/subscriptions');
    }
  };

  const saveEditSub = async () => {
    if (!editingSubscription) return;
    if (!editSubForm.plan_id) { showError('Plan is required'); return; }
    if (!editSubForm.next_billing_date) { showError('Next billing date is required'); return; }
    setEditSubSaving(true);
    try {
      await subscriptionService.updateSubscription(editingSubscription.id, {
        plan_id: editSubForm.plan_id,
        end_date: editSubForm.end_date || null,
        notes: editSubForm.notes,
        next_billing_date: editSubForm.next_billing_date,
      });
      showSuccess('Subscription updated');
      closeEditSubModal();
      loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update subscription');
    } finally {
      setEditSubSaving(false);
    }
  };

  // ── Route & Deep-Link Synchronization ──────────────────────────────────────

  useEffect(() => {
    const path = location.pathname;
    const searchParams = new URLSearchParams(location.search);
    const actionParam = searchParams.get('action');
    const customerIdParam = searchParams.get('customerId');

    // 1. Create Plan route
    if (path === '/admin/subscriptions/plans/create' || path === '/admin/subscriptions/plan/create') {
      setActiveTab('plans');
      setShowSubModal(false);
      setShowEditSubModal(false);
      setEditingPlan(null);
      setPlanForm(emptyPlanForm());
      setShowPlanModal(true);
      return;
    }

    // 2. Edit Plan route
    const planEditMatch = path.match(/\/(?:plans|plan)\/edit\/([^/]+)/);
    if (planEditMatch && planEditMatch[1]) {
      const planId = planEditMatch[1];
      setActiveTab('plans');
      setShowSubModal(false);
      setShowEditSubModal(false);
      const targetPlan = plans.find(p => p.id === planId);
      if (targetPlan) {
        setEditingPlan(targetPlan);
        setPlanForm({
          name: targetPlan.name,
          description: targetPlan.description || '',
          price: targetPlan.price,
          currency_code: targetPlan.currency_code,
          billing_interval: targetPlan.billing_interval,
          plan_type: targetPlan.plan_type,
        });
        setShowPlanModal(true);
      } else if (!loading) {
        subscriptionService.getPlanById(planId).then(fetchedPlan => {
          if (fetchedPlan) {
            setEditingPlan(fetchedPlan);
            setPlanForm({
              name: fetchedPlan.name,
              description: fetchedPlan.description || '',
              price: fetchedPlan.price,
              currency_code: fetchedPlan.currency_code,
              billing_interval: fetchedPlan.billing_interval,
              plan_type: fetchedPlan.plan_type,
            });
            setShowPlanModal(true);
          }
        }).catch(() => {});
      }
      return;
    }

    // 3. Create Subscription route or ?action=create
    if (
      path === '/admin/subscriptions/create' ||
      path === '/admin/subscriptions/subscriptions/create' ||
      (path === '/admin/subscriptions' && actionParam === 'create')
    ) {
      setActiveTab('subscriptions');
      setShowPlanModal(false);
      setShowEditSubModal(false);
      setSubForm(f => ({
        ...emptySubForm(),
        customer_id: customerIdParam || f.customer_id || '',
      }));
      setShowSubModal(true);
      return;
    }

    // 4. Edit Subscription route
    const subEditMatch = path.match(/\/subscriptions\/(?:subscriptions\/)?edit\/([^/]+)/) ||
                         path.match(/\/admin\/subscriptions\/edit\/([^/]+)/);
    if (subEditMatch && subEditMatch[1]) {
      const subId = subEditMatch[1];
      setActiveTab('subscriptions');
      setShowPlanModal(false);
      setShowSubModal(false);
      const targetSub = subscriptions.find(s => s.id === subId);
      if (targetSub) {
        setEditingSubscription(targetSub);
        setEditSubForm({
          plan_id: targetSub.plan_id,
          end_date: targetSub.end_date || '',
          notes: targetSub.notes || '',
          next_billing_date: targetSub.next_billing_date,
        });
        setShowEditSubModal(true);
      } else if (!loading) {
        subscriptionService.getSubscriptionById(subId).then(fetchedSub => {
          if (fetchedSub) {
            setEditingSubscription(fetchedSub);
            setEditSubForm({
              plan_id: fetchedSub.plan_id,
              end_date: fetchedSub.end_date || '',
              notes: fetchedSub.notes || '',
              next_billing_date: fetchedSub.next_billing_date,
            });
            setShowEditSubModal(true);
          }
        }).catch(() => {});
      }
      return;
    }

    // 5. Tab routes
    if (path === '/admin/subscriptions/subscriptions' || path === '/admin/subscriptions/list') {
      setActiveTab('subscriptions');
      setShowPlanModal(false);
      setShowSubModal(false);
      setShowEditSubModal(false);
    } else if (path === '/admin/subscriptions/plans') {
      setActiveTab('plans');
      setShowPlanModal(false);
      setShowSubModal(false);
      setShowEditSubModal(false);
    } else if (path === '/admin/subscriptions') {
      setShowPlanModal(false);
      setShowSubModal(false);
      setShowEditSubModal(false);
    }
  }, [location.pathname, location.search, plans, subscriptions, loading]);

  // ── Status change handler ──────────────────────────────────────────────────

   const changeSubStatus = async (sub: CustomerSubscription, status: CustomerSubscription['status']) => {
     const labels: Record<CustomerSubscription['status'], string> = {
       active: 'activate', draft: 'save as draft', paused: 'pause', cancelled: 'cancel', expired: 'expire',
     };
     const label = labels[status];
     const typeMap: Record<string, 'danger' | 'warning' | 'info'> = {
       active: 'info', draft: 'info', paused: 'warning', cancelled: 'danger', expired: 'warning',
     };
     const confirmed = await confirm({
       title: `${label.charAt(0).toUpperCase() + label.slice(1)} Subscription`,
       message: `${label.charAt(0).toUpperCase() + label.slice(1)} subscription for "${sub.customer?.company_name || sub.customer?.contact_person}"?`,
       confirmText: label.charAt(0).toUpperCase() + label.slice(1),
       cancelText: 'Cancel',
       type: typeMap[status] ?? 'warning',
     });
     if (!confirmed) return;
     const actionLabel = `${label.charAt(0).toUpperCase() + label.slice(1)}ing subscription…`;
     startAction(actionLabel);
     try {
       await subscriptionService.updateSubscriptionStatus(sub.id, status);
       showSuccess(`Subscription status updated to ${status}`);
       loadData();
     } catch (err) {
       showError(err instanceof Error ? err.message : 'Failed to update status');
     } finally {
       endAction();
     }
   };

   const handleCloneSubscription = async (sub: CustomerSubscription) => {
     startAction('Cloning subscription as draft…');
     try {
       const cloned = await subscriptionService.cloneSubscription(sub.id);
       showSuccess(`Subscription cloned as Draft (${cloned.subscription_number || cloned.id.slice(0, 8)})`);
       loadData();
     } catch (err) {
       showError(err instanceof Error ? err.message : 'Failed to clone subscription');
     } finally {
       endAction();
     }
   };

   const handleDeleteSubscription = async (sub: CustomerSubscription) => {
     const confirmed = await confirm({
       title: 'Delete Draft Subscription',
       message: `Are you sure you want to delete draft subscription ${sub.subscription_number || ''}? This action cannot be undone.`,
       confirmText: 'Delete',
       cancelText: 'Cancel',
       type: 'danger',
     });
     if (!confirmed) return;
     startAction('Deleting draft subscription…');
     try {
       await subscriptionService.deleteSubscription(sub.id);
       showSuccess('Draft subscription deleted');
       loadData();
     } catch (err) {
       showError(err instanceof Error ? err.message : 'Failed to delete draft subscription');
     } finally {
       endAction();
     }
   };

   const handleGenerateDraftInvoice = async (sub: CustomerSubscription) => {
     const confirmed = await confirm({
       title: 'Generate Draft Invoice',
       message: `Generate a draft invoice for subscription "${sub.plan?.name}" — ${sub.customer?.company_name || sub.customer?.contact_person}?`,
       confirmText: 'Generate',
       cancelText: 'Cancel',
       type: 'info',
     });
     if (!confirmed) return;
     startAction('Generating draft invoice — this may take a few seconds…');
     try {
       const invoice = await subscriptionService.generateDraftInvoice(sub.id);
       showSuccess(`Draft invoice ${invoice.invoice_number} created successfully!`);
       loadData();
     } catch (err) {
       showError(`Failed to generate draft invoice: ${err instanceof Error ? err.message : 'Unknown error'}`);
     } finally {
       endAction();
     }
   };

   const handleGenerateAllDraftInvoices = async () => {
     const confirmed = await confirm({
       title: 'Generate All Draft Invoices',
       message: 'Generate draft invoices for all due subscriptions? This will create draft invoices for all active subscriptions whose next billing date is today or in the past.',
       confirmText: 'Generate All',
       cancelText: 'Cancel',
       type: 'info',
     });
     if (!confirmed) return;
     startAction('Generating draft invoices for all due subscriptions…');
     try {
       const invoices = await invoiceService.generateDraftInvoicesFromSubscriptions();
       showSuccess(`${invoices.length} draft invoice(s) generated successfully!`);
       loadData();
     } catch (err) {
       showError(`Failed to generate draft invoices: ${err instanceof Error ? err.message : 'Unknown error'}`);
     } finally {
       endAction();
     }
   };

  const activePlanCount = plans.filter(p => p.is_active).length;
  const activeSubCount = subscriptions.filter(s => s.status === 'active').length;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex-1 bg-gray-50 min-h-screen">

      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Subscription Management</h1>
            <p className="text-sm text-gray-500 mt-0.5">Manage plans and customer subscriptions</p>
          </div>
          <button
            onClick={loadData}
            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
        <div className="flex gap-6 mt-4">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Package className="w-4 h-4 text-blue-500" />
            <span><strong className="text-gray-900">{activePlanCount}</strong> active plans</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Users className="w-4 h-4 text-green-500" />
            <span><strong className="text-gray-900">{activeSubCount}</strong> active subscriptions</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Receipt className="w-4 h-4 text-purple-500" />
            <span>Draft invoices auto-generated monthly (1st of month)</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200">
        <div className="flex px-6">
          {(['plans', 'subscriptions'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => handleTabChange(tab)}
              className={`relative px-4 py-3 text-sm font-medium border-b-2 transition-colors capitalize ${
                activeTab === tab
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab}
              {tab === 'subscriptions' && expiringSoon.length > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 text-xs font-bold rounded-full bg-amber-500 text-white">
                  {expiringSoon.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="p-6">
        {loading ? (
          <div className="flex justify-center py-16">
            <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
          </div>
        ) : activeTab === 'plans' ? (
          renderPlans()
        ) : (
          renderSubscriptions()
        )}
      </div>

      {/* ── Plan Modal ──────────────────────────────────────────────────── */}
      {showPlanModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">
                {editingPlan ? 'Edit Plan' : 'Create Plan'}
              </h2>
              <button onClick={closePlanModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Plan Name *</label>
                <input
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={planForm.name}
                  onChange={e => setPlanForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Starter Monthly"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={2}
                  value={planForm.description}
                  onChange={e => setPlanForm(p => ({ ...p, description: e.target.value }))}
                  placeholder="Brief description of what's included"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Price *</label>
                  <input
                    type="number" min="0" step="0.01"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={planForm.price || ''}
                    onChange={e => setPlanForm(p => ({ ...p, price: parseFloat(e.target.value) || 0 }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Currency</label>
                  <select
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={planForm.currency_code}
                    onChange={e => setPlanForm(p => ({ ...p, currency_code: e.target.value }))}
                  >
                    {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Billing Interval</label>
                  <select
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={planForm.billing_interval}
                    onChange={e => setPlanForm(p => ({ ...p, billing_interval: e.target.value as 'monthly' | 'annual' }))}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="annual">Annual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Plan Type</label>
                  <select
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={planForm.plan_type}
                    onChange={e => setPlanForm(p => ({ ...p, plan_type: e.target.value as CreateSubscriptionPlanData['plan_type'] }))}
                  >
                    {PLAN_TYPES.map(t => (
                      <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={closePlanModal}
                className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={savePlan}
                disabled={planSaving}
                className="px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {planSaving && <RefreshCw className="w-3 h-3 animate-spin" />}
                {editingPlan ? 'Update Plan' : 'Create Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Create Subscription Modal ───────────────────────────────────── */}
      {showSubModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">Create Subscription</h2>
              <button onClick={closeSubModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Customer *</label>
                <select
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={subForm.customer_id}
                  onChange={e => setSubForm(f => ({ ...f, customer_id: e.target.value }))}
                >
                  <option value="">Select customer…</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {formatCustomerOption(c, companies, selectedCompany)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Plan *</label>
                <select
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={subForm.plan_id}
                  onChange={e => setSubForm(f => ({ ...f, plan_id: e.target.value }))}
                >
                  <option value="">Select plan…</option>
                  {plans.filter(p => p.is_active).map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatCurrencyWithSymbol(p.price, p.currency_code)} / {p.billing_interval}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Start Date *</label>
                  <input
                    type="date"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={subForm.start_date}
                    onChange={e => setSubForm(f => ({ ...f, start_date: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
                  <input
                    type="date"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={subForm.end_date || ''}
                    onChange={e => setSubForm(f => ({ ...f, end_date: e.target.value || undefined }))}
                  />
                </div>
              </div>
              {subForm.plan_id && subForm.start_date && (() => {
                const plan = plans.find(p => p.id === subForm.plan_id);
                if (!plan) return null;
                const next = subscriptionService.calculateNextBillingDate(subForm.start_date, plan.billing_interval);
                return (
                  <div className="flex items-center gap-2 text-sm text-blue-700 bg-blue-50 rounded-lg px-3 py-2">
                    <Calendar className="w-4 h-4 flex-shrink-0" />
                    First invoice generated on: <strong>{new Date(next).toLocaleDateString()}</strong>
                  </div>
                );
              })()}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={2}
                  value={subForm.notes || ''}
                  onChange={e => setSubForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Optional notes"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={closeSubModal}
                className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={saveSub}
                disabled={subSaving}
                className="px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {subSaving && <RefreshCw className="w-3 h-3 animate-spin" />}
                Create Subscription
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit Subscription Modal ─────────────────────────────────────── */}
      {showEditSubModal && editingSubscription && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Edit Subscription</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {editingSubscription.customer?.company_name || editingSubscription.customer?.contact_person}
                </p>
              </div>
              <button onClick={closeEditSubModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Plan *</label>
                <select
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={editSubForm.plan_id}
                  onChange={e => setEditSubForm(f => ({ ...f, plan_id: e.target.value }))}
                >
                  {plans.filter(p => p.is_active || p.id === editSubForm.plan_id).map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatCurrencyWithSymbol(p.price, p.currency_code)} / {p.billing_interval}
                      {!p.is_active ? ' (inactive)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    End Date
                    <span className="ml-1 text-xs text-gray-400">(leave blank for ongoing)</span>
                  </label>
                  <input
                    type="date"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={editSubForm.end_date}
                    onChange={e => setEditSubForm(f => ({ ...f, end_date: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Next Billing Date *
                  </label>
                  <input
                    type="date"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={editSubForm.next_billing_date}
                    onChange={e => setEditSubForm(f => ({ ...f, next_billing_date: e.target.value }))}
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={2}
                  value={editSubForm.notes}
                  onChange={e => setEditSubForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Optional notes"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={closeEditSubModal}
                className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={saveEditSub}
                disabled={editSubSaving}
                className="px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {editSubSaving && <RefreshCw className="w-3 h-3 animate-spin" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Confirm Dialog ──────────────────────────────────────────────── */}
      <ConfirmDialog {...dialogProps} />
    </div>
  );

  // ── Tab renderers ──────────────────────────────────────────────────────────

  function renderPlans() {
    return (
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-gray-900">Subscription Plans</h2>
          <button
            onClick={() => openCreatePlan()}
            className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> New Plan
          </button>
        </div>

        {plans.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 py-16 text-center">
            <Package className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">No plans yet. Create your first subscription plan.</p>
            <button onClick={() => openCreatePlan()} className="mt-4 px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700">
              Create Plan
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map(plan => (
              <div
                key={plan.id}
                className={`bg-white rounded-xl border ${plan.is_active ? 'border-gray-200' : 'border-gray-100 opacity-60'} p-5 flex flex-col gap-3`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-gray-900">{plan.name}</h3>
                    {plan.description && (
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{plan.description}</p>
                    )}
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${plan.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {plan.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-gray-900">{formatCurrencyWithSymbol(plan.price, plan.currency_code)}</span>
                  <span className="text-sm text-gray-500">/ {plan.billing_interval}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full capitalize">{plan.plan_type}</span>
                  <span className="text-xs px-2 py-0.5 bg-purple-50 text-purple-700 rounded-full capitalize">{plan.billing_interval}</span>
                </div>
                <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                  <button
                    onClick={() => openEditPlan(plan)}
                    className="flex items-center gap-1 text-xs text-gray-600 hover:text-blue-600 px-2 py-1 rounded hover:bg-blue-50"
                  >
                    <Edit className="w-3 h-3" /> Edit
                  </button>
                  {plan.is_active ? (
                    <button
                      onClick={() => deactivatePlan(plan)}
                      className="flex items-center gap-1 text-xs text-gray-600 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50"
                    >
                      <Trash2 className="w-3 h-3" /> Deactivate
                    </button>
                  ) : (
                    <button
                      onClick={() => reactivatePlan(plan)}
                      className="flex items-center gap-1 text-xs text-gray-600 hover:text-green-600 px-2 py-1 rounded hover:bg-green-50"
                    >
                      <CheckCircle className="w-3 h-3" /> Reactivate
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  function renderSubscriptions() {
    return (
      <div>
        {/* Expiry warning banner */}
        <ExpiryBanner expiring={expiringSoon} onDismiss={() => setExpiryDismissed(true)} />

         <div className="flex items-center justify-between mb-4">
           <div className="flex items-center gap-3">
             <h2 className="text-base font-semibold text-gray-900">Customer Subscriptions</h2>
             <select
               className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
               value={statusFilter}
               onChange={e => setStatusFilter(e.target.value)}
             >
               <option value="all">All Status</option>
               <option value="active">Active</option>
               <option value="draft">Draft</option>
               <option value="paused">Paused</option>
               <option value="cancelled">Cancelled</option>
               <option value="expired">Expired</option>
             </select>
           </div>
           <div className="flex items-center gap-2">
             <button
               onClick={handleGenerateAllDraftInvoices}
               className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-green-600 rounded-lg hover:bg-green-700"
             >
               <FileText className="w-4 h-4" /> Generate Draft Invoices
             </button>
             <button
               onClick={() => openCreateSub()}
               className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700"
             >
               <Plus className="w-4 h-4" /> New Subscription
             </button>
           </div>
         </div>

        {subscriptions.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 py-16 text-center">
            <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">No subscriptions found.</p>
            <button onClick={() => openCreateSub()} className="mt-4 px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700">
              Create Subscription
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[980px] divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Sub ID</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Plan</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Amount</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Next Invoice</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Expires</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider sticky right-0 bg-gray-50 z-10 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {subscriptions.map(sub => {
                  const isExpiringSoon = expiringSoon.some(e => e.id === sub.id);
                  const subNumber = sub.subscription_number || sub.id.slice(0, 8);
                  return (
                    <tr key={sub.id} className={`group hover:bg-gray-50 transition-colors ${isExpiringSoon ? 'bg-amber-50/40' : ''}`}>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-mono text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded font-semibold">
                          {subNumber}
                        </div>
                        {sub.source_subscription && (
                          <div className="text-[11px] text-gray-500 flex items-center gap-1 mt-1">
                            <Copy className="w-3 h-3 text-gray-400" /> Cloned from {sub.source_subscription.subscription_number || 'parent draft'}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          {sub.customer?.company_name || sub.customer?.contact_person || '—'}
                        </div>
                        {sub.customer?.customer_code && (
                          <div className="text-xs font-mono text-indigo-600 mt-0.5">
                            {getPrimaryCustomerId(
                              sub.customer as Parameters<typeof getPrimaryCustomerId>[0],
                              companies,
                              selectedCompany
                            )}
                          </div>
                        )}
                        {sub.customer?.email && (
                          <div className="text-xs text-gray-500">{sub.customer.email}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{sub.plan?.name || '—'}</div>
                        <div className="text-xs text-gray-500 capitalize">
                          {sub.plan?.plan_type} · {sub.plan?.billing_interval}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          {sub.plan ? formatCurrencyWithSymbol(sub.plan.price, sub.plan.currency_code) : '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-sm text-gray-900">
                          {sub.status === 'active'
                            ? new Date(sub.next_billing_date).toLocaleDateString()
                            : '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {sub.end_date ? (
                          <div className={`text-xs font-medium ${isExpiringSoon ? 'text-amber-600' : 'text-gray-600'}`}>
                            {isExpiringSoon && <AlertCircle className="w-3 h-3 inline mr-1" />}
                            {new Date(sub.end_date).toLocaleDateString()}
                          </div>
                        ) : (
                          <div className="text-xs text-gray-400">Ongoing</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full ${statusBadge(sub.status)}`}>
                          {statusIcon(sub.status)}
                          {sub.status.charAt(0).toUpperCase() + sub.status.slice(1)}
                        </span>
                      </td>
                       <td className={`px-4 py-3.5 whitespace-nowrap text-right sticky right-0 z-10 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)] ${isExpiringSoon ? 'bg-amber-50/90 group-hover:bg-gray-50' : 'bg-white group-hover:bg-gray-50'}`}>
                         <ActionMenu
                           sub={sub}
                           onStatusChange={changeSubStatus}
                           onEdit={openEditSub}
                           onGenerateInvoice={handleGenerateDraftInvoice}
                           onClone={handleCloneSubscription}
                           onDeleteDraft={handleDeleteSubscription}
                         />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }
};

export default SubscriptionManagement;
