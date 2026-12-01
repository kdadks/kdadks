import jsPDF from 'jspdf';
import { PDFBrandingUtils, type PDFDimensions } from './pdfBrandingUtils';
import type {
  Employee,
  HRDocumentSettings,
  OfferLetterData,
  SalaryCertificateData,
  ExperienceCertificateData,
  RelievingLetterData,
  Form16Data,
  Form24QData,
} from '../types/employee';
import type { CompanySettings } from '../types/invoice';

export interface EmploymentPDFContext {
  companySettings: CompanySettings | null;
  hrSettings: HRDocumentSettings | null;
  documentNumber?: string;
  documentDate?: string;
}

export const COLORS = {
  primary: [15, 23, 42] as [number, number, number],     // Slate-900
  headerBg: [30, 41, 59] as [number, number, number],    // Slate-800
  subtleBg: [241, 245, 249] as [number, number, number], // Slate-100
  labelBg: [248, 250, 252] as [number, number, number],  // Slate-50
  border: [203, 213, 225] as [number, number, number],   // Slate-300
  muted: [100, 116, 139] as [number, number, number],    // Slate-500
  accent: [37, 99, 235] as [number, number, number],     // Blue-600
};

export function formatDateLong(dateStr?: string): string {
  const date = dateStr ? new Date(dateStr) : new Date();
  if (Number.isNaN(date.getTime())) {
    return dateStr || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  }
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

function formatAmount(amount: number | undefined | null, currencyCode = 'INR'): string {
  const val = Number(amount || 0);
  const formatted = val.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return `${currencyCode} ${formatted}`;
}

function formatNumberIN(amount: number | undefined | null): string {
  return Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export interface PageHelper {
  dimensions: PDFDimensions;
  contentWidth: number;
  getY: () => number;
  setY: (y: number) => void;
  addY: (delta: number) => void;
  checkPageBreak: (spaceNeeded: number) => Promise<boolean>;
  writeWrappedText: (text: string, indent?: number, fontSize?: number, lineHeight?: number) => Promise<void>;
  writeSectionHeading: (heading: string) => Promise<void>;
  writeBulletPoint: (text: string) => Promise<void>;
  drawKeyValueTable: (rows: Array<[string, string]>) => Promise<void>;
  drawTitleAndMeta: (
    title: string,
    options?: {
      confidential?: boolean;
      dateStr?: string;
    }
  ) => Promise<void>;
  finalizeFooters: (confidential?: boolean) => void;
}

export async function createPageHelper(
  pdf: jsPDF,
  ctx: EmploymentPDFContext
): Promise<PageHelper> {
  const dimensions = PDFBrandingUtils.getStandardDimensions();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const pageWidth = pdf.internal.pageSize.getWidth();
  const contentWidth = dimensions.rightMargin - dimensions.leftMargin;
  const companyName = ctx.companySettings?.company_name || 'Kdadks';

  let contentStartY = dimensions.topMargin;
  let contentEndY = pageHeight - dimensions.bottomMargin;

  const applyPageBranding = async () => {
    if (ctx.companySettings) {
      const br = await PDFBrandingUtils.applyBranding(pdf, ctx.companySettings, dimensions);
      contentStartY = br.contentStartY;
      contentEndY = br.contentEndY;
    } else {
      contentStartY = dimensions.topMargin;
      contentEndY = pageHeight - dimensions.bottomMargin;
    }
  };

  await applyPageBranding();
  let currentY = contentStartY;

  const addNewPage = async () => {
    pdf.addPage();
    await applyPageBranding();
    currentY = contentStartY;
  };

  const checkPageBreak = async (spaceNeeded: number): Promise<boolean> => {
    if (currentY + spaceNeeded > contentEndY - 8) {
      await addNewPage();
      return true;
    }
    return false;
  };

  const writeWrappedText = async (
    text: string,
    indent = 0,
    fontSize = 10,
    lineHeight = 5.2
  ) => {
    pdf.setFontSize(fontSize);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...COLORS.primary);
    const maxWidth = contentWidth - indent;
    const lines = pdf.splitTextToSize(text, maxWidth);
    for (const line of lines) {
      await checkPageBreak(lineHeight + 2);
      pdf.text(line, dimensions.leftMargin + indent, currentY);
      currentY += lineHeight;
    }
  };

  const writeSectionHeading = async (heading: string) => {
    await checkPageBreak(14);
    currentY += 2;
    pdf.setFontSize(10.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...COLORS.primary);
    pdf.text(heading, dimensions.leftMargin, currentY);
    currentY += 1.5;
    pdf.setDrawColor(...COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.line(dimensions.leftMargin, currentY, dimensions.rightMargin, currentY);
    currentY += 5.5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
  };

  const writeBulletPoint = async (text: string) => {
    const lineHeight = 5.2;
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(...COLORS.primary);
    const maxWidth = contentWidth - 10;
    const lines = pdf.splitTextToSize(text, maxWidth);
    await checkPageBreak(lines.length * lineHeight + 2);
    pdf.text('•', dimensions.leftMargin + 3, currentY);
    for (let i = 0; i < lines.length; i++) {
      if (i > 0) {
        await checkPageBreak(lineHeight + 2);
      }
      pdf.text(lines[i], dimensions.leftMargin + 8, currentY);
      currentY += lineHeight;
    }
  };

  const drawKeyValueTable = async (rows: Array<[string, string]>) => {
    const validRows = rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
    if (validRows.length === 0) return;

    const labelColW = 54;
    const valueColW = contentWidth - labelColW;
    const lineHeight = 4.8;

    for (const [label, value] of validRows) {
      pdf.setFontSize(9.5);
      const valLines = pdf.splitTextToSize(String(value), valueColW - 6);
      const rowH = Math.max(7.2, valLines.length * lineHeight + 3.2);
      await checkPageBreak(rowH + 1);

      // Label cell
      pdf.setFillColor(...COLORS.labelBg);
      pdf.setDrawColor(...COLORS.border);
      pdf.setLineWidth(0.25);
      pdf.rect(dimensions.leftMargin, currentY, labelColW, rowH, 'FD');

      // Value cell
      pdf.setFillColor(255, 255, 255);
      pdf.rect(dimensions.leftMargin + labelColW, currentY, valueColW, rowH, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(...COLORS.primary);
      pdf.text(label, dimensions.leftMargin + 3, currentY + 4.8, { maxWidth: labelColW - 6 });

      pdf.setFont('helvetica', 'normal');
      let valY = currentY + 4.8;
      for (const line of valLines) {
        pdf.text(line, dimensions.leftMargin + labelColW + 3, valY);
        valY += lineHeight;
      }

      currentY += rowH;
    }
    currentY += 4;
  };

  const drawTitleAndMeta = async (
    title: string,
    options?: { confidential?: boolean; dateStr?: string }
  ) => {
    const cs = ctx.companySettings;
    // Fallback corporate letterhead if no header image is configured
    if (!cs?.header_image_data) {
      pdf.setFontSize(14);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(...COLORS.primary);
      pdf.text(companyName, dimensions.leftMargin, currentY);
      currentY += 5;

      const addrParts = [
        cs?.address_line1,
        cs?.address_line2,
        [cs?.city, cs?.state, cs?.postal_code].filter(Boolean).join(', '),
      ].filter(Boolean);
      if (addrParts.length > 0) {
        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...COLORS.muted);
        pdf.text(addrParts.join(', '), dimensions.leftMargin, currentY, { maxWidth: contentWidth });
        currentY += 4;
      }

      const contactParts = [
        cs?.email ? `Email: ${cs.email}` : '',
        cs?.phone ? `Tel: ${cs.phone}` : '',
        cs?.website ? `Web: ${cs.website}` : '',
        cs?.cin ? `CIN: ${cs.cin}` : '',
      ].filter(Boolean);
      if (contactParts.length > 0) {
        pdf.setFontSize(8);
        pdf.setTextColor(...COLORS.muted);
        pdf.text(contactParts.join('  |  '), dimensions.leftMargin, currentY, { maxWidth: contentWidth });
        currentY += 4;
      }

      pdf.setDrawColor(...COLORS.headerBg);
      pdf.setLineWidth(0.6);
      pdf.line(dimensions.leftMargin, currentY, dimensions.rightMargin, currentY);
      currentY += 6;
    }

    // Confidentiality marking
    if (options?.confidential) {
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(...COLORS.muted);
      pdf.text('STRICTLY PRIVATE & CONFIDENTIAL', dimensions.rightMargin, currentY, { align: 'right' });
      currentY += 5;
    }

    // Document Title Banner
    pdf.setFontSize(13);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...COLORS.primary);
    pdf.text(title, pageWidth / 2, currentY, { align: 'center' });
    currentY += 2.5;
    pdf.setDrawColor(...COLORS.headerBg);
    pdf.setLineWidth(0.4);
    pdf.line(pageWidth / 2 - 35, currentY, pageWidth / 2 + 35, currentY);
    currentY += 7;

    // Reference No. & Date bar
    pdf.setFontSize(9.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...COLORS.primary);
    const refText = `Ref. No: ${ctx.documentNumber || 'HR/DOC/OFFICIAL'}`;
    const dateText = `Date: ${formatDateLong(options?.dateStr || ctx.documentDate)}`;
    pdf.text(refText, dimensions.leftMargin, currentY);
    pdf.text(dateText, dimensions.rightMargin, currentY, { align: 'right' });
    currentY += 8;
    pdf.setFont('helvetica', 'normal');
  };

  const finalizeFooters = (confidential = true) => {
    const totalPages = pdf.getNumberOfPages();
    const hasFooterImg = Boolean(ctx.companySettings?.footer_image_data);
    const footerY = hasFooterImg ? contentEndY + 2 : pageHeight - 10;

    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(...COLORS.muted);
      if (!hasFooterImg) {
        pdf.setDrawColor(...COLORS.border);
        pdf.setLineWidth(0.2);
        pdf.line(dimensions.leftMargin, footerY - 3, dimensions.rightMargin, footerY - 3);
      }
      const leftFooter = [
        confidential ? 'Private & Confidential' : '',
        companyName,
        ctx.documentNumber ? `Ref: ${ctx.documentNumber}` : '',
      ]
        .filter(Boolean)
        .join('  |  ');
      pdf.text(leftFooter, dimensions.leftMargin, footerY);
      pdf.text(`Page ${i} of ${totalPages}`, dimensions.rightMargin, footerY, { align: 'right' });
    }
    pdf.setTextColor(0, 0, 0);
  };

  return {
    dimensions,
    contentWidth,
    getY: () => currentY,
    setY: (y: number) => {
      currentY = y;
    },
    addY: (delta: number) => {
      currentY += delta;
    },
    checkPageBreak,
    writeWrappedText,
    writeSectionHeading,
    writeBulletPoint,
    drawKeyValueTable,
    drawTitleAndMeta,
    finalizeFooters,
  };
}

export function drawSignatoryBlock(
  pdf: jsPDF,
  helper: PageHelper,
  companyName: string,
  signatoryName?: string,
  signatoryDesignation?: string,
  signatoryContact?: string
) {
  let y = helper.getY();
  const left = helper.dimensions.leftMargin;

  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...COLORS.primary);
  pdf.text(`For ${companyName}`, left, y);
  y += 14;

  pdf.setFont('helvetica', 'bold');
  pdf.text(signatoryName || 'Authorized Signatory', left, y);
  y += 5;

  if (signatoryDesignation) {
    pdf.setFont('helvetica', 'normal');
    pdf.text(signatoryDesignation, left, y);
    y += 5;
  }

  if (signatoryContact) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(...COLORS.muted);
    pdf.text(signatoryContact, left, y);
    y += 5;
  }

  pdf.setTextColor(0, 0, 0);
  helper.setY(y);
}

// ─── 1. Offer Letter ──────────────────────────────────────────────────────────

export async function buildOfferLetterPDF(
  employee: Employee,
  data: OfferLetterData,
  ctx: EmploymentPDFContext
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const companyName = ctx.companySettings?.company_name || 'Kdadks';
  const helper = await createPageHelper(pdf, ctx);
  const { dimensions, contentWidth } = helper;

  if (!data.salary_breakdown) {
    data.salary_breakdown = {
      basic: employee.basic_salary,
      hra: employee.hra || 0,
      special_allowance: employee.special_allowance || 0,
      other_allowances: employee.other_allowances || 0,
      gross_salary: employee.gross_salary,
    };
  }
  if (!data.annual_ctc) {
    data.annual_ctc = employee.gross_salary * 12;
  }

  await helper.drawTitleAndMeta('LETTER OF OFFER OF EMPLOYMENT', {
    confidential: true,
    dateStr: data.offer_date || ctx.documentDate,
  });

  // Candidate Address Block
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
    pdf.text(`Employee / Candidate ID: ${employee.employee_number}`, dimensions.leftMargin, helper.getY());
    helper.addY(4.5);
    pdf.setFontSize(10);
    pdf.setTextColor(...COLORS.primary);
  }

  const rawAddress =
    data.candidate_address ||
    [
      employee.address_line1,
      employee.address_line2,
      [employee.city, employee.state, employee.postal_code].filter(Boolean).join(', '),
      employee.country,
    ]
      .filter(Boolean)
      .join('\n');

  if (rawAddress) {
    for (const line of rawAddress.split('\n')) {
      if (line.trim()) {
        await helper.writeWrappedText(line.trim(), 0, 9.5, 4.8);
      }
    }
  }
  helper.addY(4);

  // Subject
  await helper.checkPageBreak(12);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(`Subject: Offer of Employment – ${data.position || employee.designation}`, dimensions.leftMargin, helper.getY());
  helper.addY(8);

  // Salutation & Opening
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Dear ${employee.full_name},`, dimensions.leftMargin, helper.getY());
  helper.addY(6);

  await helper.writeWrappedText(
    `Further to your application and subsequent discussions with us, we are pleased to offer you employment with ${companyName} for the position of ${data.position || employee.designation}, on the terms and conditions set forth in this Letter of Offer.`
  );
  helper.addY(4);

  // 1. Position Details
  await helper.writeSectionHeading('1. Position & Employment Details');
  const locTypeStr = data.work_location_type
    ? data.work_location_type.charAt(0).toUpperCase() + data.work_location_type.slice(1)
    : 'Onsite';

  await helper.drawKeyValueTable([
    ['Designation / Role', data.position || employee.designation],
    ['Department', data.department || employee.department || 'Technology & Operations'],
    ['Reporting Manager', data.reporting_to || 'Reporting Manager'],
    ['Employment Type', data.employment_type || (employee.employment_type === 'full-time' ? 'Full-Time' : employee.employment_type)],
    ['Date of Joining', formatDateLong(data.joining_date || employee.date_of_joining)],
    ['Work Mode', locTypeStr],
    ['Work Location', data.work_location_type !== 'remote' ? (data.work_location || '') : 'Remote'],
  ]);

  // 2. Roles and Responsibilities
  await helper.writeSectionHeading('2. Roles and Responsibilities');
  await helper.writeWrappedText('Your primary responsibilities will include, but are not limited to:');
  helper.addY(2);

  const responsibilities = data.roles_responsibilities
    ? data.roles_responsibilities.split('\n').filter((r) => r.trim())
    : [
        'Executing assigned project deliverables and engineering/operational tasks within agreed timelines',
        'Collaborating with cross-functional teams, stakeholders, and reporting managers',
        'Adhering to company coding, quality, security, and documentation standards',
        'Maintaining accurate records and reporting project progress regularly',
        'Performing any other duties reasonably assigned by management from time to time',
      ];

  for (const resp of responsibilities) {
    await helper.writeBulletPoint(resp.trim());
  }
  helper.addY(4);

  // 3. Compensation and Benefits (Annexure Style)
  await helper.writeSectionHeading('3. Compensation and Benefits (Annexure – I)');
  const curr = employee.currency_code || 'INR';
  const b = data.salary_breakdown || {
    basic: employee.basic_salary,
    hra: employee.hra || 0,
    special_allowance: employee.special_allowance || 0,
    other_allowances: employee.other_allowances || 0,
    gross_salary: employee.gross_salary,
  };
  const grossVal = b.gross_salary || employee.gross_salary || 0;
  const ctcVal = data.annual_ctc || grossVal * 12;

  const tableLeft = dimensions.leftMargin;
  const colWidths = [85, 42, 43];
  const drawCompRow = async (cols: [string, string, string], isHeader = false, isHighlight = false) => {
    const rowHeight = 7.5;
    await helper.checkPageBreak(rowHeight + 2);
    const y = helper.getY();

    if (isHeader) {
      pdf.setFillColor(...COLORS.headerBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
    } else if (isHighlight) {
      pdf.setFillColor(...COLORS.subtleBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'bold');
    } else {
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'normal');
    }

    pdf.setDrawColor(...COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.rect(tableLeft, y, contentWidth, rowHeight, 'S');

    pdf.setFontSize(9);
    const textY = y + 5;
    pdf.text(cols[0], tableLeft + 3, textY, { maxWidth: colWidths[0] - 6 });
    pdf.text(cols[1], tableLeft + colWidths[0] + colWidths[1] - 3, textY, { align: 'right' });
    pdf.text(cols[2], tableLeft + colWidths[0] + colWidths[1] + colWidths[2] - 3, textY, { align: 'right' });

    pdf.setTextColor(0, 0, 0);
    helper.addY(rowHeight);
  };

  await drawCompRow(['Compensation Component', `Monthly (${curr})`, `Annual (${curr})`], true);
  if (b.basic) await drawCompRow(['Basic Salary', formatNumberIN(b.basic), formatNumberIN(b.basic * 12)]);
  if (b.hra) await drawCompRow(['House Rent Allowance (HRA)', formatNumberIN(b.hra), formatNumberIN(b.hra * 12)]);
  if (b.special_allowance) await drawCompRow(['Special Allowance', formatNumberIN(b.special_allowance), formatNumberIN(b.special_allowance * 12)]);
  if (b.other_allowances) await drawCompRow(['Other Allowances', formatNumberIN(b.other_allowances), formatNumberIN(b.other_allowances * 12)]);
  await drawCompRow(['Total Gross Monthly Salary', formatNumberIN(grossVal), formatNumberIN(grossVal * 12)], false, true);
  await drawCompRow(['Annual Cost to Company (CTC)', '-', formatNumberIN(ctcVal)], false, true);

  helper.addY(4);
  await helper.writeWrappedText(
    data.salary_payment_note ||
      'Salary will be disbursed monthly as per the company payroll cycle, subject to statutory deductions including TDS under Section 192 of the Income Tax Act, EPF, Professional Tax, and ESIC as applicable.'
  );
  helper.addY(3);

  const rawBenefits = data.benefits;
  const benefitsList = Array.isArray(rawBenefits)
    ? rawBenefits
    : typeof rawBenefits === 'string'
      ? (rawBenefits as string).split('\n').filter((item) => item.trim())
      : [];

  if (benefitsList.length > 0) {
    await helper.checkPageBreak(10);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text('Statutory & Employee Benefits:', dimensions.leftMargin, helper.getY());
    helper.addY(5);
    for (const benefit of benefitsList) {
      if (benefit.trim()) {
        await helper.writeBulletPoint(benefit.trim());
      }
    }
    helper.addY(2);
  }

  await helper.writeWrappedText(
    data.benefits_note ||
      'You will be entitled to benefits and facilities as per company policy, which may be revised from time to time.'
  );
  helper.addY(4);

  // 4. Working Hours & Leave
  await helper.writeSectionHeading('4. Working Hours & Leave Policy');
  await helper.writeWrappedText(
    `Standard working hours are ${data.working_hours_start || '9:30 AM'} to ${data.working_hours_end || '6:30 PM'}, ${data.working_days || 'Monday to Friday'}. ${data.additional_hours_note || 'You may be required to work additional hours based on project or business requirements.'}`
  );
  helper.addY(2);
  await helper.writeWrappedText(
    data.leave_policy_note ||
      'Leave and public holidays will be governed by the company leave policy applicable at the time of employment.'
  );
  helper.addY(4);

  // 5. Probation & Confirmation
  await helper.writeSectionHeading('5. Probation & Confirmation');
  const probationMonths = data.probation_period || 3;
  await helper.writeWrappedText(
    `You will be on probation for a period of ${probationMonths} months from your date of joining. ${data.probation_note || 'During the probation period, your performance will be reviewed, and upon successful completion, your employment will be confirmed in writing.'}`
  );
  helper.addY(4);

  // 6. Background Verification & Joining Documents
  await helper.writeSectionHeading('6. Background Verification & Joining Formalities');
  await helper.writeWrappedText(
    'This offer is contingent upon satisfactory verification of your educational qualifications, prior employment records, and identity documents (PAN, Aadhaar/Passport, Relieving Letter, and Experience Certificates from previous employers). Any discrepancy may lead to withdrawal of this offer or termination of employment.'
  );
  helper.addY(4);

  // 7. Confidentiality
  await helper.writeSectionHeading('7. Confidentiality & Non-Disclosure');
  await helper.writeWrappedText(
    data.confidentiality_note ||
      'You are required to maintain strict confidentiality of all company, client, and proprietary information, source code, data, and trade secrets during and after your employment with the company.'
  );
  helper.addY(4);

  // 8. Notice Period & Termination
  await helper.writeSectionHeading('8. Notice Period & Termination');
  const noticeDays = data.notice_period || 30;
  await helper.writeWrappedText(
    data.termination_note ||
      `Following confirmation, either party may terminate this employment by providing ${noticeDays} days' prior written notice or basic salary in lieu thereof, subject to management approval and handover completion.`
  );
  helper.addY(4);

  let sectionNum = 9;
  if (data.ip_clause_text) {
    await helper.writeSectionHeading(`${sectionNum++}. Intellectual Property Assignment`);
    await helper.writeWrappedText(data.ip_clause_text);
    helper.addY(4);
  }

  if (data.asset_clause_text) {
    await helper.writeSectionHeading(`${sectionNum++}. Company Assets & Return`);
    await helper.writeWrappedText(data.asset_clause_text);
    helper.addY(4);
  }

  if (data.jurisdiction) {
    await helper.writeSectionHeading(`${sectionNum++}. Governing Law & Jurisdiction`);
    await helper.writeWrappedText(
      `This offer and your employment shall be governed by and construed in accordance with the laws of ${data.jurisdiction}, and courts therein shall have exclusive jurisdiction.`
    );
    helper.addY(4);
  }

  if (data.terms_and_conditions) {
    await helper.writeSectionHeading('Additional Terms and Conditions');
    await helper.writeWrappedText(data.terms_and_conditions);
    helper.addY(4);
  }

  if (data.other_details) {
    await helper.writeSectionHeading('Additional Information');
    await helper.writeWrappedText(data.other_details);
    helper.addY(4);
  }

  // Closing & Signature
  await helper.checkPageBreak(55);
  await helper.writeWrappedText(
    `We welcome you to ${companyName} and look forward to a mutually rewarding and successful association.`
  );
  helper.addY(5);
  pdf.setFont('helvetica', 'normal');
  pdf.text('Warm regards,', dimensions.leftMargin, helper.getY());
  helper.addY(7);

  drawSignatoryBlock(
    pdf,
    helper,
    companyName,
    data.signatory_name || ctx.hrSettings?.signatory_name || 'Authorized Signatory',
    data.signatory_designation || ctx.hrSettings?.signatory_designation || 'Human Resources',
    data.signatory_contact || (ctx.companySettings?.phone ? `Contact: ${ctx.companySettings.phone}` : undefined)
  );
  helper.addY(6);

  // Acceptance Section
  if (data.acceptance_section !== false) {
    await helper.checkPageBreak(55);
    pdf.setDrawColor(...COLORS.border);
    pdf.setLineWidth(0.3);
    pdf.line(dimensions.leftMargin, helper.getY(), dimensions.rightMargin, helper.getY());
    helper.addY(7);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.text('ACCEPTANCE OF OFFER', dimensions.leftMargin, helper.getY());
    helper.addY(6);

    await helper.writeWrappedText(
      `I, ${employee.full_name}, have read, understood, and hereby accept the offer of employment with ${companyName} on the terms and conditions stated in this letter.`
    );
    helper.addY(12);

    pdf.setFontSize(9.5);
    pdf.text('Candidate Signature: __________________________', dimensions.leftMargin, helper.getY());
    pdf.text('Date: ______________________', dimensions.rightMargin - 55, helper.getY());
    helper.addY(8);
    pdf.text(`Name: ${employee.full_name}`, dimensions.leftMargin, helper.getY());
    pdf.text('Place: _____________________', dimensions.rightMargin - 55, helper.getY());
  }

  helper.finalizeFooters(true);
  return pdf;
}

// ─── 2. Salary Certificate ────────────────────────────────────────────────────

export async function buildSalaryCertificatePDF(
  employee: Employee,
  data: SalaryCertificateData,
  ctx: EmploymentPDFContext
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const companyName = ctx.companySettings?.company_name || 'our organization';
  const helper = await createPageHelper(pdf, ctx);
  const { dimensions, contentWidth } = helper;

  if (!data.salary_breakdown) {
    data.salary_breakdown = {
      basic: employee.basic_salary,
      hra: employee.hra || 0,
      special_allowance: employee.special_allowance || 0,
      other_allowances: employee.other_allowances || 0,
      gross_monthly: employee.gross_salary,
    };
  }
  if (!data.annual_gross) {
    data.annual_gross = employee.gross_salary * 12;
  }

  await helper.drawTitleAndMeta('SALARY CERTIFICATE', {
    confidential: true,
    dateStr: ctx.documentDate,
  });

  await helper.checkPageBreak(12);
  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.text('TO WHOMSOEVER IT MAY CONCERN', dimensions.leftMargin, helper.getY());
  helper.addY(8);

  await helper.writeWrappedText(
    `This is to certify that ${employee.full_name} is a bonafide full-time employee of ${companyName}, currently serving as ${employee.designation}${employee.department ? ` in the ${employee.department} department` : ''}.`
  );
  helper.addY(4);

  await helper.drawKeyValueTable([
    ['Employee Name', employee.full_name],
    ['Employee ID', employee.employee_number || 'N/A'],
    ['Designation', employee.designation],
    ['Department', employee.department || 'N/A'],
    ['Date of Joining', formatDateLong(employee.date_of_joining)],
    ['PAN', employee.pan_number || ''],
    ['Salary Period', `${data.period_from || 'Current'} to ${data.period_to || 'Present'}`],
  ]);

  await helper.writeSectionHeading('Monthly & Annual Compensation Breakdown');
  const currSymbol = employee.currency_code || 'INR';
  const tableLeft = dimensions.leftMargin;
  const colWidths = [85, 42, 43];

  const drawRow = async (cols: [string, string, string], isHeader = false, isHighlight = false) => {
    const rowHeight = 7.5;
    await helper.checkPageBreak(rowHeight + 2);
    const y = helper.getY();

    if (isHeader) {
      pdf.setFillColor(...COLORS.headerBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
    } else if (isHighlight) {
      pdf.setFillColor(...COLORS.subtleBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'bold');
    } else {
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'normal');
    }

    pdf.setDrawColor(...COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.rect(tableLeft, y, contentWidth, rowHeight, 'S');

    pdf.setFontSize(9);
    const textY = y + 5;
    pdf.text(cols[0], tableLeft + 3, textY, { maxWidth: colWidths[0] - 6 });
    pdf.text(cols[1], tableLeft + colWidths[0] + colWidths[1] - 3, textY, { align: 'right' });
    pdf.text(cols[2], tableLeft + colWidths[0] + colWidths[1] + colWidths[2] - 3, textY, { align: 'right' });

    pdf.setTextColor(0, 0, 0);
    helper.addY(rowHeight);
  };

  await drawRow(['Salary Component', `Monthly (${currSymbol})`, `Annual (${currSymbol})`], true);
  const b = data.salary_breakdown;
  if (b.basic) await drawRow(['Basic Salary', formatNumberIN(b.basic), formatNumberIN(b.basic * 12)]);
  if (b.hra) await drawRow(['House Rent Allowance (HRA)', formatNumberIN(b.hra), formatNumberIN(b.hra * 12)]);
  if (b.special_allowance) await drawRow(['Special Allowance', formatNumberIN(b.special_allowance), formatNumberIN(b.special_allowance * 12)]);
  if (b.other_allowances > 0) await drawRow(['Other Allowances', formatNumberIN(b.other_allowances), formatNumberIN(b.other_allowances * 12)]);

  const grossVal = b.gross_monthly || employee.gross_salary;
  const annualVal = data.annual_gross || grossVal * 12;
  await drawRow(['Gross Monthly Salary', formatNumberIN(grossVal), formatNumberIN(grossVal * 12)], false, true);
  await drawRow(['Annual Gross Salary (CTC)', '-', formatNumberIN(annualVal)], false, true);

  helper.addY(6);

  if (data.purpose) {
    await helper.writeWrappedText(`Purpose of Issue: ${data.purpose}`);
    helper.addY(3);
  }

  await helper.writeWrappedText(
    'This certificate is issued upon the specific request of the employee for official verification, banking, or statutory record purposes without any liability on the part of the company.'
  );
  helper.addY(10);

  await helper.checkPageBreak(35);
  drawSignatoryBlock(
    pdf,
    helper,
    companyName,
    (data as any).signatory_name || ctx.hrSettings?.signatory_name || 'Authorized Signatory',
    (data as any).signatory_designation || ctx.hrSettings?.signatory_designation || 'Human Resources',
    ctx.companySettings?.email ? `HR Verification: ${ctx.companySettings.email}` : undefined
  );

  helper.finalizeFooters(true);
  return pdf;
}

// ─── 3. Experience Certificate ────────────────────────────────────────────────

export async function buildExperienceCertificatePDF(
  employee: Employee,
  data: ExperienceCertificateData,
  ctx: EmploymentPDFContext
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const companyName = ctx.companySettings?.company_name || 'our organization';
  const helper = await createPageHelper(pdf, ctx);
  const { dimensions } = helper;

  await helper.drawTitleAndMeta('EXPERIENCE CERTIFICATE', {
    confidential: false,
    dateStr: data.issued_date || ctx.documentDate,
  });

  await helper.checkPageBreak(12);
  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.text('TO WHOMSOEVER IT MAY CONCERN', dimensions.leftMargin, helper.getY());
  helper.addY(8);

  const empName = data.employee_name || employee.full_name;
  await helper.writeWrappedText(
    `This is to certify that ${empName} (Employee ID: ${employee.employee_number || 'N/A'}) was employed with ${companyName} from ${formatDateLong(data.date_of_joining)} to ${formatDateLong(data.last_working_date)}.`
  );
  helper.addY(4);

  await helper.drawKeyValueTable([
    ['Employee Name', empName],
    ['Employee ID', employee.employee_number || 'N/A'],
    ['Designation', data.designation || employee.designation],
    ['Department', data.department || employee.department || 'Technology & Operations'],
    ['Date of Joining', formatDateLong(data.date_of_joining)],
    ['Last Working Day', formatDateLong(data.last_working_date)],
  ]);

  if (data.roles_responsibilities) {
    await helper.writeSectionHeading('Key Roles & Responsibilities');
    const roleLines = data.roles_responsibilities.split('\n').filter((line) => line.trim());
    for (const role of roleLines) {
      await helper.writeBulletPoint(role.trim());
    }
    helper.addY(4);
  }

  if (data.performance_note) {
    await helper.writeWrappedText(data.performance_note);
    helper.addY(4);
  }

  if (data.conduct_note) {
    await helper.writeWrappedText(data.conduct_note);
    helper.addY(4);
  }

  await helper.writeWrappedText(
    `We appreciate ${employee.first_name}'s contributions during the tenure with ${companyName} and wish them every success in all future professional endeavors.`
  );
  helper.addY(12);

  await helper.checkPageBreak(35);
  drawSignatoryBlock(
    pdf,
    helper,
    companyName,
    data.signatory_name || ctx.hrSettings?.signatory_name || 'Authorized Signatory',
    data.signatory_designation || ctx.hrSettings?.signatory_designation || 'Human Resources',
    data.contact_details || (ctx.companySettings?.email ? `HR Contact: ${ctx.companySettings.email}` : undefined)
  );

  helper.finalizeFooters(false);
  return pdf;
}

// ─── 4. Relieving Letter ──────────────────────────────────────────────────────

export async function buildRelievingLetterPDF(
  employee: Employee,
  data: RelievingLetterData,
  ctx: EmploymentPDFContext
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const companyName = ctx.companySettings?.company_name || 'our organization';
  const helper = await createPageHelper(pdf, ctx);
  const { dimensions } = helper;

  await helper.drawTitleAndMeta('RELIEVING LETTER', {
    confidential: true,
    dateStr: data.issued_date || ctx.documentDate,
  });

  // Addressee
  await helper.checkPageBreak(25);
  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  pdf.text('To,', dimensions.leftMargin, helper.getY());
  helper.addY(5);
  pdf.setFont('helvetica', 'bold');
  pdf.text(data.employee_name || employee.full_name, dimensions.leftMargin, helper.getY());
  helper.addY(5);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Employee ID: ${data.employee_number || employee.employee_number || 'N/A'}`, dimensions.leftMargin, helper.getY());
  helper.addY(5);
  pdf.text(`Designation: ${data.designation || employee.designation}`, dimensions.leftMargin, helper.getY());
  helper.addY(8);

  // Subject
  pdf.setFont('helvetica', 'bold');
  pdf.text(`Subject: Relieving from Services of ${companyName}`, dimensions.leftMargin, helper.getY());
  helper.addY(8);

  pdf.setFont('helvetica', 'normal');
  pdf.text(`Dear ${employee.first_name},`, dimensions.leftMargin, helper.getY());
  helper.addY(6);

  await helper.writeWrappedText(
    data.notice_text ||
      `Further to your resignation${data.resignation_date ? ` dated ${formatDateLong(data.resignation_date)}` : ''}, this is to confirm that you have been relieved from the services of ${companyName} effective close of business hours on ${formatDateLong(data.relieving_date)}.`
  );
  helper.addY(4);

  await helper.drawKeyValueTable([
    ['Employee Name', data.employee_name || employee.full_name],
    ['Employee ID', data.employee_number || employee.employee_number || 'N/A'],
    ['Designation', data.designation || employee.designation],
    ['Department', data.department || employee.department || 'Technology & Operations'],
    ['Date of Joining', formatDateLong(data.date_of_joining)],
    ['Resignation Date', data.resignation_date ? formatDateLong(data.resignation_date) : ''],
    ['Last Working Day', formatDateLong(data.last_working_date)],
    ['Relieving Date', formatDateLong(data.relieving_date)],
    ['Notice Period Status', data.notice_period_served || ''],
  ]);

  if (data.handover_completion || data.assets_returned || data.dues_cleared) {
    await helper.writeSectionHeading('Exit Clearance & Full & Final Settlement');
    if (data.handover_completion) {
      await helper.writeBulletPoint('Knowledge transfer and handover of responsibilities have been completed satisfactorily.');
    }
    if (data.assets_returned) {
      await helper.writeBulletPoint('All company-issued IT assets, ID cards, and access credentials have been returned.');
    }
    if (data.dues_cleared) {
      await helper.writeBulletPoint('All financial and full & final settlement dues have been cleared.');
    }
    helper.addY(4);
  }

  if (data.ip_clause_text) {
    await helper.writeWrappedText(data.ip_clause_text);
    helper.addY(3);
  }
  if (data.asset_clause_text) {
    await helper.writeWrappedText(data.asset_clause_text);
    helper.addY(3);
  }

  await helper.writeWrappedText(
    'Please note that your obligations regarding confidentiality, non-disclosure, and intellectual property continue to remain in effect post-separation as per your employment agreement.'
  );
  helper.addY(4);

  await helper.writeWrappedText(
    `We thank you for your services to ${companyName} and wish you all the best in your future endeavors.`
  );
  helper.addY(12);

  await helper.checkPageBreak(35);
  drawSignatoryBlock(
    pdf,
    helper,
    companyName,
    data.signatory_name || ctx.hrSettings?.signatory_name || 'Authorized Signatory',
    data.signatory_designation || ctx.hrSettings?.signatory_designation || 'Human Resources',
    data.contact_details || (ctx.companySettings?.email ? `HR Contact: ${ctx.companySettings.email}` : undefined)
  );

  helper.finalizeFooters(true);
  return pdf;
}

// ─── 5. Form 16 ───────────────────────────────────────────────────────────────

export async function buildForm16PDF(
  employee: Employee,
  data: Form16Data,
  ctx: EmploymentPDFContext
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const helper = await createPageHelper(pdf, ctx);
  const { dimensions, contentWidth } = helper;

  await helper.drawTitleAndMeta('FORM 16 — TDS CERTIFICATE', {
    confidential: true,
    dateStr: ctx.documentDate,
  });

  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...COLORS.muted);
  pdf.text(
    '[See rule 31(1)(a)] — Certificate under section 203 of the Income-tax Act, 1961 for tax deducted at source on salary',
    dimensions.leftMargin,
    helper.getY(),
    { maxWidth: contentWidth }
  );
  helper.addY(8);

  await helper.drawKeyValueTable([
    ['Assessment / Financial Year', data.financial_year],
    ['Employer Name', data.employer.name],
    ['Employer Address', data.employer.address || ''],
    ['Employer TAN / PAN', `TAN: ${data.employer.tan}  |  PAN: ${data.employer.pan}`],
    ['Employee Name', data.employee.name],
    ['Employee PAN', data.employee.pan],
    ['Employee Address', data.employee.address || ''],
  ]);

  await helper.writeSectionHeading('Salary & Tax Computation Summary');
  const curr = employee.currency_code || 'INR';
  const tableLeft = dimensions.leftMargin;
  const colWidths = [125, 45];

  const drawForm16Row = async (label: string, value: string, isHeader = false, isHighlight = false) => {
    const rowHeight = 7;
    await helper.checkPageBreak(rowHeight + 2);
    const y = helper.getY();

    if (isHeader) {
      pdf.setFillColor(...COLORS.headerBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
    } else if (isHighlight) {
      pdf.setFillColor(...COLORS.subtleBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'bold');
    } else {
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'normal');
    }

    pdf.setDrawColor(...COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.rect(tableLeft, y, contentWidth, rowHeight, 'S');

    const textY = y + 4.8;
    pdf.setFontSize(9);
    pdf.text(label, tableLeft + 3, textY, { maxWidth: colWidths[0] - 6 });
    if (value) {
      pdf.text(value, tableLeft + colWidths[0] + colWidths[1] - 3, textY, { align: 'right' });
    }
    pdf.setTextColor(0, 0, 0);
    helper.addY(rowHeight);
  };

  await drawForm16Row('Particulars / Income Component', `Amount (${curr})`, true);
  await drawForm16Row('1. Gross Salary u/s 17(1)', formatAmount(data.salary_details.gross_salary, curr));
  await drawForm16Row('2. Allowances exempt u/s 10', formatAmount(data.salary_details.allowances, curr));
  await drawForm16Row('3. Value of Perquisites u/s 17(2)', formatAmount(data.salary_details.perquisites, curr));
  await drawForm16Row('4. Profits in lieu of salary u/s 17(3)', formatAmount(data.salary_details.profits_in_lieu, curr));

  await drawForm16Row('Less: Deductions under Section 16', '', false, true);
  await drawForm16Row('  (a) Standard Deduction u/s 16(ia)', formatAmount(data.deductions.standard_deduction, curr));
  await drawForm16Row('  (b) Entertainment Allowance u/s 16(ii)', formatAmount(data.deductions.entertainment_allowance, curr));
  await drawForm16Row('  (c) Professional Tax u/s 16(iii)', formatAmount(data.deductions.professional_tax, curr));

  await drawForm16Row('5. Income Chargeable under "Salaries"', formatAmount(data.income_chargeable, curr), false, true);
  await drawForm16Row('Deductions under Chapter VI-A', '', false, true);
  await drawForm16Row('  (a) Section 80C (PF/ELSS/LIC)', formatAmount(data.chapter_vi_deductions.section_80c, curr));
  await drawForm16Row('  (b) Section 80D (Health Insurance)', formatAmount(data.chapter_vi_deductions.section_80d, curr));
  await drawForm16Row('  (c) Other Chapter VI-A Deductions', formatAmount(data.chapter_vi_deductions.other, curr));

  await drawForm16Row('6. Total Taxable Income', formatAmount(data.income_chargeable, curr), false, true);
  await drawForm16Row('7. Tax Computed on Total Income', formatAmount(data.tax_computed, curr));
  await drawForm16Row('8. Less: Relief under Section 89', formatAmount(data.relief_under_89, curr));
  await drawForm16Row('9. Net Tax Payable', formatAmount(data.tax_payable, curr), false, true);
  await drawForm16Row('10. Total TDS Deducted & Deposited', formatAmount(data.tds_deducted, curr), false, true);

  helper.addY(10);
  await helper.checkPageBreak(35);
  pdf.setFontSize(9.5);
  pdf.setFont('helvetica', 'normal');
  pdf.text('Signature of the person responsible for deduction of tax', dimensions.leftMargin, helper.getY());
  helper.addY(8);

  drawSignatoryBlock(
    pdf,
    helper,
    data.employer.name || ctx.companySettings?.company_name || 'Kdadks',
    ctx.hrSettings?.signatory_name || 'Authorized Signatory',
    ctx.hrSettings?.signatory_designation || 'Finance & Payroll'
  );

  helper.finalizeFooters(true);
  return pdf;
}

// ─── 6. Form 24Q ──────────────────────────────────────────────────────────────

export async function buildForm24QPDF(
  data: Form24QData,
  ctx: EmploymentPDFContext
): Promise<jsPDF> {
  const pdf = new jsPDF('p', 'mm', 'a4');
  pdf.setFont('helvetica');

  const helper = await createPageHelper(pdf, ctx);
  const { dimensions, contentWidth } = helper;

  await helper.drawTitleAndMeta('FORM 24Q — QUARTERLY TDS STATEMENT', {
    confidential: true,
    dateStr: ctx.documentDate,
  });

  await helper.drawKeyValueTable([
    ['Financial Year', data.financial_year],
    ['Quarter', `Q${data.quarter}`],
    ['Employer Name', data.employer.name],
    ['Employer TAN / PAN', `TAN: ${data.employer.tan}  |  PAN: ${data.employer.pan}`],
  ]);

  await helper.writeSectionHeading('Employee-Wise TDS Schedule');
  const tableLeft = dimensions.leftMargin;
  const colWidths = [60, 35, 35, 40];

  const draw24QRow = async (cols: [string, string, string, string], isHeader = false, isHighlight = false) => {
    const rowHeight = 7;
    await helper.checkPageBreak(rowHeight + 2);
    const y = helper.getY();

    if (isHeader) {
      pdf.setFillColor(...COLORS.headerBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
    } else if (isHighlight) {
      pdf.setFillColor(...COLORS.subtleBg);
      pdf.rect(tableLeft, y, contentWidth, rowHeight, 'F');
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'bold');
    } else {
      pdf.setTextColor(...COLORS.primary);
      pdf.setFont('helvetica', 'normal');
    }

    pdf.setDrawColor(...COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.rect(tableLeft, y, contentWidth, rowHeight, 'S');

    const textY = y + 4.8;
    pdf.setFontSize(8.5);
    pdf.text(cols[0], tableLeft + 3, textY, { maxWidth: colWidths[0] - 5 });
    pdf.text(cols[1], tableLeft + colWidths[0] + 3, textY);
    pdf.text(cols[2], tableLeft + colWidths[0] + colWidths[1] + colWidths[2] - 3, textY, { align: 'right' });
    pdf.text(cols[3], tableLeft + colWidths[0] + colWidths[1] + colWidths[2] + 3, textY, { maxWidth: colWidths[3] - 5 });

    pdf.setTextColor(0, 0, 0);
    helper.addY(rowHeight);
  };

  await draw24QRow(['Employee Name', 'PAN', 'TDS Amount (INR)', 'Challan Ref No.'], true);
  for (const emp of data.employees) {
    await draw24QRow([
      emp.employee_name,
      emp.pan,
      formatNumberIN(emp.tds_deducted),
      emp.challan_details?.challan_number || '-',
    ]);
  }
  await draw24QRow(['Total Quarterly TDS Withheld', '-', formatAmount(data.total_tds, 'INR'), '-'], false, true);

  helper.addY(12);
  await helper.checkPageBreak(35);
  drawSignatoryBlock(
    pdf,
    helper,
    data.employer.name || ctx.companySettings?.company_name || 'Kdadks',
    ctx.hrSettings?.signatory_name || 'Authorized Signatory',
    ctx.hrSettings?.signatory_designation || 'Finance & Payroll'
  );

  helper.finalizeFooters(true);
  return pdf;
}
