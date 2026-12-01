/**
 * ITWala Academy Internship Program – Document Templates Utility
 *
 * Provides:
 *   1. Version-control helpers & RBAC configuration
 *   2. Validation functions for required fields
 *   3. Legal disclaimer & compliance text
 *   4. PDF generators for Intern Offer Letter and Experience Certificate
 *   5. Default form-data factories
 *
 * Template version: ITWala-Intern-v1.0.0
 * Last modified: 2026-04-23
 * Author: ITWala HR Systems
 * Approval status: approved
 */

import jsPDF from 'jspdf';
import {
  createPageHelper,
  drawSignatoryBlock,
  COLORS,
  formatDateLong,
} from './employmentDocumentPdfGenerator';
import type {
  Employee,
  InternOfferLetterData,
  InternExperienceCertificateData,
  DocumentVersionMeta,
  InternDocumentRBAC,
  ApprovalStatus,
} from '../types/employee';
import type { CompanySettings } from '../types/invoice';

// ─── Template Constants ───────────────────────────────────────────────────────

export const INTERN_TEMPLATE_VERSION = 'ITWala-Intern-v1.0.0';
export const PROGRAM_NAME_DEFAULT = 'ITWala Academy Internship Program';

// ─── RBAC Configuration ───────────────────────────────────────────────────────

/**
 * Role-Based Access Control for intern documents.
 *
 * viewer    – read-only; can download published PDFs
 * editor    – can create/edit drafts and pending_approval docs
 * approver  – can approve/reject documents; cannot publish
 * publisher – can publish approved documents to the employee portal
 */
export const INTERN_DOCUMENT_RBAC: InternDocumentRBAC = {
  viewer:    ['view', 'download'],
  editor:    ['view', 'download', 'create', 'edit_draft', 'submit_for_approval'],
  approver:  ['view', 'download', 'approve', 'reject', 'add_comments'],
  publisher: ['view', 'download', 'approve', 'reject', 'publish', 'archive'],
};

/** Returns whether a given role can perform a specific action */
export function canPerformAction(role: keyof InternDocumentRBAC, action: string): boolean {
  return INTERN_DOCUMENT_RBAC[role]?.includes(action) ?? false;
}

// ─── Version-Control Helpers ─────────────────────────────────────────────────

/** Creates a fresh DocumentVersionMeta for a new document */
export function createVersionMeta(
  author: string,
  overrides?: Partial<DocumentVersionMeta>
): DocumentVersionMeta {
  const now = new Date().toISOString();
  return {
    version: '1.0.0',
    created_at: now,
    modified_at: now,
    author,
    approval_status: 'draft',
    template_version: INTERN_TEMPLATE_VERSION,
    document_ref: `ITWALA-INTERN-${Date.now()}`,
    ...overrides,
  };
}

/** Bumps the patch version and updates modified_at */
export function bumpVersion(meta: DocumentVersionMeta, by: 'patch' | 'minor' | 'major' = 'patch'): DocumentVersionMeta {
  const [major, minor, patch] = meta.version.split('.').map(Number);
  let newVersion: string;
  if (by === 'major') newVersion = `${major + 1}.0.0`;
  else if (by === 'minor') newVersion = `${major}.${minor + 1}.0`;
  else newVersion = `${major}.${minor}.${patch + 1}`;
  return { ...meta, version: newVersion, modified_at: new Date().toISOString() };
}

/** Transitions a document to the next approval status */
export function transitionApprovalStatus(
  meta: DocumentVersionMeta,
  newStatus: ApprovalStatus,
  approvedBy?: string
): DocumentVersionMeta {
  return {
    ...meta,
    approval_status: newStatus,
    approved_by: approvedBy ?? meta.approved_by,
    modified_at: new Date().toISOString(),
  };
}

// ─── Legal Disclaimer Text ────────────────────────────────────────────────────

export const INTERN_LEGAL_DISCLAIMER = `This internship is offered under the ITWala Academy Internship Program and is governed by applicable Indian labour laws, including but not limited to the Apprentices Act 1961 and the National Apprenticeship Promotion Scheme (NAPS) guidelines where applicable. The internship is primarily educational in nature and does not constitute regular employment. The intern is not entitled to statutory employment benefits (PF, ESIC, gratuity) unless explicitly stated. The company reserves the right to terminate the internship at any time for conduct unbecoming of an intern or breach of any clause herein. All work product created during the internship remains the exclusive intellectual property of Kdadks / ITWala Academy. The intern agrees to maintain strict confidentiality of all proprietary information encountered during the program.`;

export const INTERN_CONFIDENTIALITY_CLAUSE = `The intern agrees to keep all information relating to the company's business, clients, technology, processes, and trade secrets strictly confidential, both during and for a period of two (2) years after the conclusion of the internship. Unauthorized disclosure may result in legal action.`;

export const INTERN_IP_ASSIGNMENT_CLAUSE = `All inventions, developments, improvements, and other intellectual property created by the intern in the course of the internship shall be the sole and exclusive property of Kdadks / ITWala Academy. The intern hereby assigns all rights, title, and interest in such work product to the company.`;

// ─── Validation ───────────────────────────────────────────────────────────────

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/** Validates required and recommended fields for an Intern Offer Letter */
export function validateInternOfferLetter(data: Partial<InternOfferLetterData>): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Required fields
  if (!data.position?.trim()) errors.push('Intern role / position is required.');
  if (!data.department?.trim()) errors.push('Department is required.');
  if (!data.joining_date) errors.push('Internship start date (joining_date) is required.');
  if (!data.end_date) errors.push('Internship end date is required.');
  if (!data.program_name?.trim()) errors.push('Program name is required (e.g., "ITWala Academy Internship Program").');

  // Date logic
  if (data.joining_date && data.end_date) {
    const start = new Date(data.joining_date);
    const end = new Date(data.end_date);
    if (end <= start) {
      errors.push('End date must be after the start date.');
    }
  }

  // Stipend consistency
  if (data.is_paid === true && (!data.stipend_amount || data.stipend_amount <= 0)) {
    errors.push('Stipend amount must be greater than zero for a paid internship.');
  }

  // Recommended (warnings)
  if (!data.supervisor_name?.trim()) warnings.push('Supervisor name is recommended for clarity.');
  if (!data.duties_and_responsibilities?.trim()) warnings.push('Duties and responsibilities are recommended.');
  if (!data.internship_scope?.trim()) warnings.push('Internship scope description is recommended.');

  return { isValid: errors.length === 0, errors, warnings };
}

/** Validates required and recommended fields for an Intern Experience Certificate */
export function validateInternExperienceCertificate(
  data: Partial<InternExperienceCertificateData>
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!data.employee_name?.trim()) errors.push('Intern name is required.');
  if (!data.designation?.trim()) errors.push('Intern designation / role title is required.');
  if (!data.date_of_joining) errors.push('Internship start date is required.');
  if (!data.last_working_date) errors.push('Internship end date is required.');
  if (!data.program_name?.trim()) errors.push('Program name is required.');

  if (data.date_of_joining && data.last_working_date) {
    const start = new Date(data.date_of_joining);
    const end = new Date(data.last_working_date);
    if (end < start) {
      errors.push('Last working date must be after the joining date.');
    }
  }

  if (!data.signatory_name?.trim()) warnings.push('Signatory name is recommended.');
  if (!data.signatory_designation?.trim()) warnings.push('Signatory designation is recommended.');

  return { isValid: errors.length === 0, errors, warnings };
}

// ─── Date Utility ─────────────────────────────────────────────────────────────

function calcDurationMonths(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  const months =
    (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  if (months < 1) {
    const days = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
    return `${days} day${days !== 1 ? 's' : ''}`;
  }
  return `${months} month${months !== 1 ? 's' : ''}`;
}

// ─── PDF Generator: Intern Offer Letter ──────────────────────────────────────

/**
 * Generates a jsPDF instance for an ITWala Academy Internship Offer Letter.
 * Extends the base offer-letter template with internship-specific sections
 * (scope, duration, unpaid status disclaimer, supervisor, IP/NDA clauses).
 */
export async function generateInternOfferLetterPDF(
  employee: Employee,
  data: InternOfferLetterData,
  companySettings: CompanySettings | null,
  signatoryName?: string,
  signatoryDesignation?: string,
  docMeta?: { documentNumber?: string; documentDate?: string }
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const companyName = companySettings?.company_name || 'Kdadks';
  const programName = data.program_name || PROGRAM_NAME_DEFAULT;
  const helper = await createPageHelper(pdf, {
    companySettings,
    hrSettings: null,
    documentNumber: docMeta?.documentNumber || data.version_meta?.document_ref,
    documentDate: docMeta?.documentDate || data.offer_date,
  });
  const { dimensions } = helper;

  await helper.drawTitleAndMeta('INTERNSHIP OFFER LETTER', {
    confidential: true,
    dateStr: data.offer_date || docMeta?.documentDate,
  });

  // ── Addressee ──────────────────────────────────────────────────────────────
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...COLORS.primary);
  pdf.text('To,', dimensions.leftMargin, helper.getY());
  helper.addY(5);
  pdf.setFont('helvetica', 'bold');
  pdf.text(employee.full_name, dimensions.leftMargin, helper.getY());
  helper.addY(5);
  pdf.setFont('helvetica', 'normal');

  if (employee.employee_number) {
    pdf.setFontSize(9);
    pdf.setTextColor(...COLORS.muted);
    pdf.text(`Intern / Candidate ID: ${employee.employee_number}`, dimensions.leftMargin, helper.getY());
    helper.addY(4.5);
    pdf.setFontSize(10);
    pdf.setTextColor(...COLORS.primary);
  }

  if (data.candidate_address) {
    for (const line of data.candidate_address.split('\n')) {
      if (line.trim()) await helper.writeWrappedText(line.trim(), 0, 9.5, 4.8);
    }
  } else if (employee.address_line1) {
    const addrLines = [
      employee.address_line1,
      employee.address_line2,
      [employee.city, employee.state, employee.postal_code].filter(Boolean).join(', '),
    ].filter(Boolean);
    for (const line of addrLines) {
      await helper.writeWrappedText(line!, 0, 9.5, 4.8);
    }
  }
  helper.addY(4);

  // ── Subject & Program ──────────────────────────────────────────────────────
  await helper.checkPageBreak(14);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(`Subject: Internship Offer Letter – ${data.position}`, dimensions.leftMargin, helper.getY());
  helper.addY(5.5);
  pdf.setFontSize(9.5);
  pdf.setTextColor(...COLORS.muted);
  pdf.text(`Program: ${programName}${data.program_batch ? ` (${data.program_batch})` : ''}`, dimensions.leftMargin, helper.getY());
  pdf.setTextColor(...COLORS.primary);
  helper.addY(8);

  // ── Opening paragraph ──────────────────────────────────────────────────────
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(`Dear ${employee.full_name},`, dimensions.leftMargin, helper.getY());
  helper.addY(6);
  await helper.writeWrappedText(
    `We are pleased to offer you an internship position as ${data.position} in the ${data.department} department at ${companyName} under the ${programName}. This offer is valid subject to the terms and conditions set out below.`
  );
  helper.addY(4);

  // ── 1. Internship & Position Summary Table ─────────────────────────────────
  await helper.writeSectionHeading('1. Internship & Position Details');
  const duration = data.internship_duration || calcDurationMonths(data.joining_date, data.end_date);
  const locTypeStr = data.work_location_type
    ? data.work_location_type.charAt(0).toUpperCase() + data.work_location_type.slice(1)
    : 'Onsite';

  await helper.drawKeyValueTable([
    ['Intern Title / Role', data.position],
    ['Department', data.department],
    ['Program & Batch', `${programName}${data.program_batch ? ` — ${data.program_batch}` : ''}`],
    ['Supervisor / Mentor', `${data.supervisor_name || 'Assigned Mentor'}${data.supervisor_title ? ` (${data.supervisor_title})` : ''}`],
    ['Internship Start Date', formatDateLong(data.joining_date)],
    ['Internship End Date', formatDateLong(data.end_date)],
    ['Duration', duration],
    ['Work Mode', locTypeStr],
    ['Work Location', data.work_location_type !== 'remote' ? (data.work_location || '') : 'Remote'],
    [
      'Working Hours',
      data.working_hours_start && data.working_hours_end
        ? `${data.working_hours_start} – ${data.working_hours_end}, ${data.working_days || 'Monday to Friday'}`
        : '',
    ],
  ]);

  // ── 2. Internship Scope & Program Notes ────────────────────────────────────
  await helper.writeSectionHeading('2. Internship Scope & Objectives');
  await helper.writeWrappedText(
    data.internship_scope ||
      `This internship is structured to provide hands-on practical experience in ${data.department}. The scope may be refined by your supervisor based on project requirements and learning progress.`
  );
  if (data.program_notes) {
    helper.addY(2);
    await helper.writeWrappedText(data.program_notes);
  }
  helper.addY(4);

  // ── 3. Duties & Responsibilities ───────────────────────────────────────────
  await helper.writeSectionHeading('3. Duties, Responsibilities & Learning Objectives');
  await helper.writeWrappedText('During the internship, you will be expected to:');
  helper.addY(2);
  const duties = data.duties_and_responsibilities
    ? data.duties_and_responsibilities.split('\n').filter((d) => d.trim())
    : [
        'Assist the team with project-related tasks as assigned by the supervisor',
        'Participate in team meetings, standups, and knowledge-sharing sessions',
        'Document work progress and submit periodic reports to the supervisor',
        'Adhere to company policies, code of conduct, and information security standards',
        'Perform other learning-oriented tasks reasonably assigned by the supervisor',
      ];
  for (const duty of duties) {
    await helper.writeBulletPoint(duty.trim());
  }

  if (data.learning_objectives) {
    helper.addY(3);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text('Learning Objectives:', dimensions.leftMargin, helper.getY());
    helper.addY(5);
    for (const obj of data.learning_objectives.split('\n').filter((o) => o.trim())) {
      await helper.writeBulletPoint(obj.trim());
    }
  }
  helper.addY(4);

  // ── 4. Stipend & Reimbursements ────────────────────────────────────────────
  await helper.writeSectionHeading('4. Stipend & Reimbursements');
  if (!data.is_paid) {
    await helper.writeWrappedText(
      'This internship is UNPAID. No salary, stipend, or monetary remuneration will be paid to the intern unless explicitly amended in writing by the company. The primary benefit is professional development, mentorship, and an official certificate of completion.'
    );
  } else {
    const currency = data.stipend_currency || 'INR';
    const amount = (data.stipend_amount ?? 0).toLocaleString('en-IN');
    await helper.writeWrappedText(
      `This internship carries a monthly stipend of ${currency} ${amount}, payable at the end of each calendar month subject to applicable statutory deductions.`
    );
  }
  if (data.reimbursement_details) {
    helper.addY(2);
    await helper.writeWrappedText(`Reimbursements: ${data.reimbursement_details}`);
  }
  helper.addY(4);

  // ── 5. Code of Conduct & Ethics ────────────────────────────────────────────
  await helper.writeSectionHeading('5. Code of Conduct & Professional Ethics');
  await helper.writeWrappedText(
    `As an intern at ${companyName}, you are expected to maintain high standards of professional integrity, punctual attendance, respectful communication, and compliance with all company directives, IT security rules, and workplace policies.`
  );
  helper.addY(4);

  let sectionNum = 6;
  if (data.confidentiality_clause !== false) {
    await helper.writeSectionHeading(`${sectionNum++}. Confidentiality & Non-Disclosure`);
    await helper.writeWrappedText(INTERN_CONFIDENTIALITY_CLAUSE);
    helper.addY(4);
  }

  if (data.ip_assignment_clause !== false) {
    await helper.writeSectionHeading(`${sectionNum++}. Intellectual Property Assignment`);
    await helper.writeWrappedText(
      data.ip_clause_text ||
        `All source code, designs, algorithms, intellectual property, and documentation produced by the intern during this program shall remain the exclusive property of ${companyName}.`
    );
    helper.addY(4);
  }

  await helper.writeSectionHeading(`${sectionNum++}. Company Assets Care & Return`);
  await helper.writeWrappedText(
    data.asset_clause_text ||
      `The intern is responsible for the care and proper ethical use of all ${companyName}-issued equipment, software access, and data. All physical and digital company assets must be returned immediately upon program exit.`
  );
  helper.addY(4);

  await helper.writeSectionHeading(`${sectionNum++}. Termination & Notice Period`);
  await helper.writeWrappedText(
    `Either party may terminate this internship engagement at any time by providing 7 days' written notice. In cases of gross misconduct, breach of confidentiality, or policy violation, ${companyName} reserves the right to terminate the internship immediately without prior notice.`
  );
  helper.addY(4);

  if (data.jurisdiction) {
    await helper.writeSectionHeading(`${sectionNum++}. Governing Law & Jurisdiction`);
    await helper.writeWrappedText(
      `This internship agreement shall be governed by and construed in accordance with the laws of ${data.jurisdiction}.`
    );
    helper.addY(4);
  }

  await helper.writeSectionHeading(`${sectionNum++}. Legal Disclaimer & Compliance`);
  await helper.writeWrappedText(data.legal_disclaimer || INTERN_LEGAL_DISCLAIMER, 0, 9.5, 4.8);
  helper.addY(4);

  // ── Acceptance & Dual Signature Block ──────────────────────────────────────
  await helper.writeSectionHeading(`${sectionNum}. Acceptance of Offer`);
  await helper.writeWrappedText(
    'Please sign and return a copy of this letter within 3 working days to confirm your acceptance. Failure to do so may result in withdrawal of this offer.'
  );
  helper.addY(6);

  await helper.checkPageBreak(48);
  const leftColX = dimensions.leftMargin;
  const rightColX = dimensions.leftMargin + 95;
  const sigStartY = helper.getY();

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.text('Accepted by (Intern):', leftColX, sigStartY);
  pdf.line(leftColX, sigStartY + 12, leftColX + 70, sigStartY + 12);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Name: ${employee.full_name}`, leftColX, sigStartY + 18);
  pdf.text('Date: ___________________', leftColX, sigStartY + 24);

  pdf.setFont('helvetica', 'bold');
  pdf.text(`For ${companyName}:`, rightColX, sigStartY);
  pdf.line(rightColX, sigStartY + 12, rightColX + 70, sigStartY + 12);

  let rightY = sigStartY + 18;
  const sigName = data.signatory_name || signatoryName || 'Authorized Signatory';
  const sigDesig = data.signatory_designation || signatoryDesignation || 'Human Resources';
  pdf.setFont('helvetica', 'bold');
  pdf.text(sigName, rightColX, rightY);
  rightY += 5;
  pdf.setFont('helvetica', 'normal');
  pdf.text(sigDesig, rightColX, rightY);
  rightY += 5;
  if (data.signatory_contact) {
    pdf.setFontSize(8.5);
    pdf.setTextColor(...COLORS.muted);
    pdf.text(data.signatory_contact, rightColX, rightY);
  }

  helper.finalizeFooters(true);
  return pdf;
}

// ─── PDF Generator: Intern Experience Certificate ─────────────────────────────

/**
 * Generates a jsPDF instance for an ITWala Academy Internship Experience Certificate.
 * Aligned with Indian IT industry standard formatting.
 */
export async function generateInternExperienceCertificatePDF(
  employee: Employee,
  data: InternExperienceCertificateData,
  companySettings: CompanySettings | null,
  signatoryName?: string,
  signatoryDesignation?: string,
  docMeta?: { documentNumber?: string; documentDate?: string }
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const companyName = companySettings?.company_name || 'Kdadks';
  const programName = data.program_name || PROGRAM_NAME_DEFAULT;
  const helper = await createPageHelper(pdf, {
    companySettings,
    hrSettings: null,
    documentNumber: docMeta?.documentNumber || data.version_meta?.document_ref,
    documentDate: docMeta?.documentDate || data.issued_date,
  });
  const { dimensions } = helper;

  await helper.drawTitleAndMeta('INTERNSHIP EXPERIENCE CERTIFICATE', {
    confidential: false,
    dateStr: data.issued_date || docMeta?.documentDate,
  });

  // ── To Whomsoever It May Concern ───────────────────────────────────────────
  await helper.checkPageBreak(12);
  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.text('TO WHOMSOEVER IT MAY CONCERN', dimensions.leftMargin, helper.getY());
  helper.addY(8);

  const internName = data.employee_name || employee.full_name;
  const periodOfEmployment = data.period_of_employment || calcDurationMonths(data.date_of_joining, data.last_working_date);
  const internType = data.internship_type ? ` (${data.internship_type})` : '';

  await helper.writeWrappedText(
    `This is to certify that ${internName} successfully completed an internship${internType} as ${data.designation}${data.department ? ` in the ${data.department} department` : ''} at ${companyName} under the ${programName}${data.program_batch ? `, ${data.program_batch}` : ''}, from ${formatDateLong(data.date_of_joining)} to ${formatDateLong(data.last_working_date)}.`
  );
  helper.addY(4);

  // ── Structured Internship Record Table ─────────────────────────────────────
  await helper.drawKeyValueTable([
    ['Intern Name', internName],
    ['Intern ID', employee.employee_number || 'N/A'],
    ['Role / Designation', data.designation],
    ['Department', data.department || 'Technology & Operations'],
    ['Program & Batch', `${programName}${data.program_batch ? ` — ${data.program_batch}` : ''}`],
    ['Internship Period', `${formatDateLong(data.date_of_joining)} to ${formatDateLong(data.last_working_date)} (${periodOfEmployment})`],
    [
      'Supervisor / Mentor',
      data.supervisor_name
        ? `${data.supervisor_name}${data.supervisor_title ? ` (${data.supervisor_title})` : ''}`
        : '',
    ],
    [
      'Stipend Status',
      data.was_paid && data.stipend_details ? data.stipend_details : 'Unpaid Educational Internship',
    ],
  ]);

  if (data.projects_worked_on) {
    await helper.writeSectionHeading('Projects & Work Undertaken');
    for (const proj of data.projects_worked_on.split('\n').filter((p) => p.trim())) {
      await helper.writeBulletPoint(proj.trim());
    }
    helper.addY(4);
  }

  if (data.key_achievements) {
    await helper.writeSectionHeading('Key Achievements');
    await helper.writeWrappedText(data.key_achievements);
    helper.addY(4);
  }

  if (data.skills_acquired) {
    await helper.writeSectionHeading('Skills Acquired');
    await helper.writeWrappedText(data.skills_acquired);
    helper.addY(4);
  }

  if (data.performance_note) {
    await helper.writeWrappedText(data.performance_note);
    helper.addY(3);
  }
  if (data.conduct_note) {
    await helper.writeWrappedText(data.conduct_note);
    helper.addY(3);
  }

  if (data.overall_rating) {
    const ratingText = {
      excellent: 'EXCELLENT',
      good: 'GOOD',
      satisfactory: 'SATISFACTORY',
    }[data.overall_rating];
    await helper.writeWrappedText(
      `Overall, ${employee.first_name}'s performance during the internship is assessed as ${ratingText}.`
    );
    helper.addY(4);
  }

  await helper.writeWrappedText(
    `We wish ${employee.first_name} all the best in their future academic and professional endeavors.`
  );
  helper.addY(10);

  await helper.checkPageBreak(42);
  drawSignatoryBlock(
    pdf,
    helper,
    companyName,
    data.signatory_name || signatoryName || 'Authorized Signatory',
    data.signatory_designation || signatoryDesignation || 'Human Resources',
    data.contact_details || (companySettings?.email ? `HR Verification: ${companySettings.email}` : undefined)
  );
  helper.addY(4);

  await helper.writeWrappedText(
    data.legal_disclaimer ||
      'Disclaimer: This certificate is issued exclusively for verifying internship tenure at ITWala Academy / Kdadks and shall not be construed as a certificate of permanent employment.',
    0,
    8.5,
    4.5
  );

  helper.finalizeFooters(false);
  return pdf;
}

// ─── Default Form-Data Factories ─────────────────────────────────────────────

/** Returns sensible default values for a new Intern Offer Letter form */
export function getDefaultInternOfferLetterData(
  employee: Employee,
  authorName = 'HR Admin'
): InternOfferLetterData {
  const today = new Date().toISOString().split('T')[0];
  const threeMonthsLater = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  return {
    position: employee.designation || 'Intern',
    department: employee.department || '',
    offer_date: today,
    joining_date: employee.date_of_joining || today,
    end_date: threeMonthsLater,
    internship_duration: '3 months',
    program_name: PROGRAM_NAME_DEFAULT,
    is_paid: false,
    stipend_currency: 'INR',
    working_hours_start: '9:30 AM',
    working_hours_end: '6:30 PM',
    working_days: 'Monday to Friday',
    confidentiality_clause: true,
    ip_assignment_clause: true,
    version_meta: createVersionMeta(authorName),
  };
}

/** Returns sensible default values for a new Intern Experience Certificate form */
export function getDefaultInternExperienceCertData(
  employee: Employee,
  authorName = 'HR Admin'
): InternExperienceCertificateData {
  const today = new Date().toISOString().split('T')[0];
  return {
    employee_name: employee.full_name,
    designation: employee.designation || 'Intern',
    department: employee.department,
    date_of_joining: employee.date_of_joining || today,
    last_working_date: employee.date_of_leaving || today,
    program_name: PROGRAM_NAME_DEFAULT,
    was_paid: false,
    issued_date: today,
    version_meta: createVersionMeta(authorName),
  };
}
