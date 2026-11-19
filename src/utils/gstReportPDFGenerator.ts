import jsPDF from 'jspdf';
import { PDFBrandingUtils } from './pdfBrandingUtils';
import type { GSTReportPDFOptions } from '../types/finance';

export interface GSTReportPDFResult {
  pdf: jsPDF;
  blob: Blob;
  url: string;
  filename: string;
  save: () => void;
}

/**
 * Generates an official statutory Form GSTR-3B Tax Return Summary PDF
 * formatted according to Indian Law (Central Goods and Services Tax Act, 2017 & Rule 61(5)).
 */
export async function generateGSTReportPDF(
  options: GSTReportPDFOptions
): Promise<GSTReportPDFResult> {
  const { report, companySettings } = options;
  const { intake, outgoing, overallDue, periodLabel, financialYear, statutoryDueDate } = report;

  const pdf = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4'
  });
  pdf.setFont('helvetica');

  const dimensions = PDFBrandingUtils.getStandardDimensions();
  const leftMargin = dimensions.leftMargin; // 15mm
  const rightMargin = dimensions.rightMargin; // 195mm
  const contentWidth = rightMargin - leftMargin; // 180mm
  const rightTextX = rightMargin - 4; // 191mm

  const fmtInr = (amount: number): string => {
    const isNeg = amount < 0;
    const abs = Math.abs(amount);
    const val = abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return isNeg ? `-INR ${val}` : `INR ${val}`;
  };

  const formatDate = (dateStr: string): string => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return dateStr;
    }
  };

  // Apply branding (header, footer, logo)
  const branding = await PDFBrandingUtils.applyBranding(
    pdf,
    companySettings,
    dimensions
  );
  const contentStartY = branding.contentStartY;
  let contentEndY = branding.contentEndY;
  let footerStartY = branding.footerStartY;

  let currentY = contentStartY + 3;

  const addNewPage = async () => {
    pdf.addPage();
    const result = await PDFBrandingUtils.applyBranding(pdf, companySettings, dimensions);
    currentY = result.contentStartY + 3;
    contentEndY = result.contentEndY;
    footerStartY = result.footerStartY;
  };

  const checkPageBreak = async (neededHeight: number) => {
    if (currentY + neededHeight > contentEndY - 8) {
      await addNewPage();
    }
  };

  // ==================== STATUTORY FORM HEADER ====================
  pdf.setFillColor(248, 250, 252); // Slate-50
  pdf.rect(leftMargin, currentY, contentWidth, 23, 'F');
  pdf.setDrawColor(203, 213, 225); // Slate-300
  pdf.setLineWidth(0.4);
  pdf.rect(leftMargin, currentY, contentWidth, 23, 'S');

  pdf.setFontSize(12);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42); // Slate-900
  pdf.text('FORM GSTR-3B', leftMargin + 4, currentY + 6.5);

  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139); // Slate-500
  pdf.text('[See Rule 61(5) — Central Goods and Services Tax Rules, 2017]', leftMargin + 4, currentY + 11.5);
  pdf.text('Monthly / Quarterly Statutory Return for Outward Supplies, Eligible ITC and Payment of Tax', leftMargin + 4, currentY + 16.5);
  pdf.text(`Filing Period: ${periodLabel} | ${financialYear}`, leftMargin + 4, currentY + 20.5);

  // Right-side statutory metadata
  const metaX = rightTextX;
  pdf.setFontSize(8.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 41, 59);
  pdf.text(`GSTIN: ${companySettings.gstin || 'UNREGISTERED'}`, metaX, currentY + 6.5, { align: 'right' });

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Legal Name: ${companySettings.legal_name || companySettings.company_name}`, metaX, currentY + 11, { align: 'right' });
  pdf.text(`State / Jurisdiction: ${companySettings.state || 'Haryana'}`, metaX, currentY + 15.5, { align: 'right' });
  pdf.text(`Statutory Due Date: ${statutoryDueDate}`, metaX, currentY + 20, { align: 'right' });

  currentY += 27;

  // ==================== 3 KEY METRICS CARDS (INTAKE, OUTGOING, DUE) ====================
  const cardWidth = (contentWidth - 6) / 3; // 58mm each
  const cardHeight = 22;

  // 1. GST Intake (Output Tax Liability)
  pdf.setFillColor(239, 246, 255); // Blue-50
  pdf.rect(leftMargin, currentY, cardWidth, cardHeight, 'F');
  pdf.setDrawColor(191, 219, 254); // Blue-200
  pdf.rect(leftMargin, currentY, cardWidth, cardHeight, 'S');

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(29, 78, 216); // Blue-700
  pdf.text('1. GST INTAKE (OUTPUT TAX)', leftMargin + 3, currentY + 5);

  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(fmtInr(intake.totalOutputTax), leftMargin + 3, currentY + 11.5);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Taxable Turnover: ${fmtInr(intake.totalTaxableValue)}`, leftMargin + 3, currentY + 16.5);
  pdf.text(`IGST: ${fmtInr(intake.igst)} | CGST+SGST: ${fmtInr(intake.cgst + intake.sgst)}`, leftMargin + 3, currentY + 20);

  // 2. GST Outgoing (Eligible ITC)
  const card2X = leftMargin + cardWidth + 3;
  pdf.setFillColor(240, 253, 244); // Green-50
  pdf.rect(card2X, currentY, cardWidth, cardHeight, 'F');
  pdf.setDrawColor(187, 247, 208); // Green-200
  pdf.rect(card2X, currentY, cardWidth, cardHeight, 'S');

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(21, 128, 61); // Green-700
  pdf.text('2. GST OUTGOING (ELIGIBLE ITC)', card2X + 3, currentY + 5);

  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(fmtInr(outgoing.totalEligibleITC), card2X + 3, currentY + 11.5);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Eligible Purchases: ${fmtInr(outgoing.totalTaxableValue)}`, card2X + 3, currentY + 16.5);
  pdf.text(`IGST: ${fmtInr(outgoing.igst)} | CGST+SGST: ${fmtInr(outgoing.cgst + outgoing.sgst)}`, card2X + 3, currentY + 20);

  // 3. Overall Due (Tax Payable in Cash vs Credit Carried Forward)
  const card3X = card2X + cardWidth + 3;
  const isPayable = overallDue.status === 'payable';
  if (isPayable) {
    pdf.setFillColor(254, 242, 242); // Red-50
    pdf.setDrawColor(254, 202, 202);
  } else {
    pdf.setFillColor(240, 249, 255); // Sky-50
    pdf.setDrawColor(186, 230, 253);
  }
  pdf.rect(card3X, currentY, cardWidth, cardHeight, 'F');
  pdf.rect(card3X, currentY, cardWidth, cardHeight, 'S');

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  if (isPayable) {
    pdf.setTextColor(185, 28, 28);
  } else {
    pdf.setTextColor(3, 105, 161);
  }
  pdf.text(isPayable ? '3. OVERALL DUE (CASH PAYABLE)' : '3. OVERALL BALANCE (ITC C/F)', card3X + 3, currentY + 5);

  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  if (isPayable) {
    pdf.setTextColor(185, 28, 28);
  } else {
    pdf.setTextColor(3, 105, 161);
  }
  pdf.text(fmtInr(isPayable ? overallDue.totalNetPayable : overallDue.totalCreditCarriedForward), card3X + 3, currentY + 11.5);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(isPayable ? `Statutory Due: ${statutoryDueDate}` : 'No Cash Tax Outflow Required', card3X + 3, currentY + 16.5);
  pdf.text(`Paid via ITC: ${fmtInr(overallDue.total.paid_via_itc)}`, card3X + 3, currentY + 20);

  currentY += cardHeight + 5;

  // ==================== DRAW STATUTORY TABLE 3.1 ====================
  const drawTableHeader = (title: string, subtitle?: string) => {
    pdf.setFillColor(30, 58, 138); // Deep Navy #1E3A8A
    const h = subtitle ? 10 : 7;
    pdf.rect(leftMargin, currentY, contentWidth, h, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(8.5);
    pdf.setFont('helvetica', 'bold');
    pdf.text(title, leftMargin + 3, currentY + 4.8);
    if (subtitle) {
      pdf.setFontSize(6.8);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(226, 232, 240);
      pdf.text(subtitle, leftMargin + 3, currentY + 8.5);
    }
    pdf.setTextColor(0, 0, 0);
    currentY += h;
  };

  // Section Table 3.1
  drawTableHeader(
    'Table 3.1: Details of Outward Supplies and Inward Supplies Liable to Reverse Charge',
    'As per Central Goods and Services Tax Act, 2017 & Rule 61(5)'
  );

  // Column definitions for Table 3.1: 6 columns
  // Widths: Nature (60mm), Taxable (24mm), IGST (24mm), CGST (24mm), SGST (24mm), Total Tax (24mm) = 180mm
  const colW31 = [60, 24, 24, 24, 24, 24];
  const colX31 = [
    leftMargin,
    leftMargin + colW31[0],
    leftMargin + colW31[0] + colW31[1],
    leftMargin + colW31[0] + colW31[1] + colW31[2],
    leftMargin + colW31[0] + colW31[1] + colW31[2] + colW31[3],
    leftMargin + colW31[0] + colW31[1] + colW31[2] + colW31[3] + colW31[4]
  ];

  // Table 3.1 Header Row
  pdf.setFillColor(241, 245, 249); // Slate-100
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'S');

  pdf.setFontSize(6.8);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Nature of Supplies', colX31[0] + 2, currentY + 4.2);
  pdf.text('Taxable Value', colX31[1] + colW31[1] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('IGST', colX31[2] + colW31[2] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('CGST', colX31[3] + colW31[3] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('SGST', colX31[4] + colW31[4] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('Total Tax', colX31[5] + colW31[5] - 2, currentY + 4.2, { align: 'right' });
  currentY += 6;

  const render31Row = (label: string, taxable: number, igst: number, cgst: number, sgst: number, total: number, isTotal: boolean = false) => {
    const rowH = 5.5;
    if (isTotal) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(leftMargin, currentY, contentWidth, rowH, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(15, 23, 42);
    } else {
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(51, 65, 85);
    }
    pdf.setFontSize(6.7);
    pdf.setDrawColor(226, 232, 240);
    pdf.rect(leftMargin, currentY, contentWidth, rowH, 'S');

    const splitLabel = pdf.splitTextToSize(label, colW31[0] - 4);
    pdf.text(splitLabel[0] || '', colX31[0] + 2, currentY + 3.8);
    pdf.text(fmtInr(taxable), colX31[1] + colW31[1] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtInr(igst), colX31[2] + colW31[2] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtInr(cgst), colX31[3] + colW31[3] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtInr(sgst), colX31[4] + colW31[4] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtInr(total), colX31[5] + colW31[5] - 2, currentY + 3.8, { align: 'right' });
    currentY += rowH;
  };

  const t31 = intake.table31;
  render31Row('(a) Outward taxable supplies (other than zero/nil/exempt)', t31.outwardTaxable.taxable_value, t31.outwardTaxable.igst, t31.outwardTaxable.cgst, t31.outwardTaxable.sgst, t31.outwardTaxable.total_tax);
  render31Row('(b) Outward taxable supplies (zero-rated exports / SEZ)', t31.zeroRated.taxable_value, t31.zeroRated.igst, t31.zeroRated.cgst, t31.zeroRated.sgst, t31.zeroRated.total_tax);
  render31Row('(c) Other outward supplies (nil-rated, exempted)', t31.nilRatedExempt.taxable_value, t31.nilRatedExempt.igst, t31.nilRatedExempt.cgst, t31.nilRatedExempt.sgst, t31.nilRatedExempt.total_tax);
  render31Row('(d) Inward supplies liable to reverse charge', t31.inwardReverseCharge.taxable_value, t31.inwardReverseCharge.igst, t31.inwardReverseCharge.cgst, t31.inwardReverseCharge.sgst, t31.inwardReverseCharge.total_tax);
  render31Row('Total Table 3.1 Outward Liability', t31.total.taxable_value, t31.total.igst, t31.total.cgst, t31.total.sgst, t31.total.total_tax, true);

  currentY += 4;

  // ==================== DRAW STATUTORY TABLE 4 ====================
  drawTableHeader(
    'Table 4: Eligible Input Tax Credit (ITC)',
    'As per Section 16 & Section 17 of the Central Goods and Services Tax Act, 2017'
  );

  // Table 4 Header Row
  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'S');

  pdf.setFontSize(6.8);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Details / Category of ITC', colX31[0] + 2, currentY + 4.2);
  pdf.text('Taxable Value', colX31[1] + colW31[1] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('IGST', colX31[2] + colW31[2] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('CGST', colX31[3] + colW31[3] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('SGST', colX31[4] + colW31[4] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('Total ITC', colX31[5] + colW31[5] - 2, currentY + 4.2, { align: 'right' });
  currentY += 6;

  const t4 = outgoing.table4;
  render31Row('(A)(5) All other ITC (Normal inward business supplies)', t4.allOtherITC.taxable_value, t4.allOtherITC.igst, t4.allOtherITC.cgst, t4.allOtherITC.sgst, t4.allOtherITC.total_itc);
  render31Row('(A)(2) Import of services', t4.importServices.taxable_value, t4.importServices.igst, t4.importServices.cgst, t4.importServices.sgst, t4.importServices.total_itc);
  render31Row('(A)(3) Inward supplies liable to reverse charge', t4.reverseCharge.taxable_value, t4.reverseCharge.igst, t4.reverseCharge.cgst, t4.reverseCharge.sgst, t4.reverseCharge.total_itc);
  render31Row('(B) ITC Reversed (Rules 42 & 43)', t4.itcReversed.taxable_value, t4.itcReversed.igst, t4.itcReversed.cgst, t4.itcReversed.sgst, t4.itcReversed.total_itc);
  render31Row('(C) Net Eligible ITC Available (A) - (B)', t4.netEligibleITC.taxable_value, t4.netEligibleITC.igst, t4.netEligibleITC.cgst, t4.netEligibleITC.sgst, t4.netEligibleITC.total_itc, true);

  currentY += 4;

  // ==================== DRAW STATUTORY TABLE 6.1 ====================
  await checkPageBreak(38);

  drawTableHeader(
    'Table 6.1: Payment of Tax (Net Tax Payable in Cash vs Paid through ITC)',
    'As per Central Goods and Services Tax Rules, 2017 Rule 61'
  );

  // Column definitions for Table 6.1: 5 columns
  // Widths: Tax Head (44mm), Output Tax Payable (34mm), Paid via ITC (34mm), Tax Paid in Cash (34mm), Credit Carried Forward (34mm) = 180mm
  const colW61 = [44, 34, 34, 34, 34];
  const colX61 = [
    leftMargin,
    leftMargin + colW61[0],
    leftMargin + colW61[0] + colW61[1],
    leftMargin + colW61[0] + colW61[1] + colW61[2],
    leftMargin + colW61[0] + colW61[1] + colW61[2] + colW61[3]
  ];

  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'S');

  pdf.setFontSize(6.8);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Tax Head Description', colX61[0] + 2, currentY + 4.2);
  pdf.text('Total Tax Payable', colX61[1] + colW61[1] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('Paid via ITC', colX61[2] + colW61[2] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('Tax Paid in Cash', colX61[3] + colW61[3] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('ITC Balance C/F', colX61[4] + colW61[4] - 2, currentY + 4.2, { align: 'right' });
  currentY += 6;

  const render61Row = (desc: string, payable: number, paidItc: number, paidCash: number, cf: number, isTotal: boolean = false) => {
    const rowH = 5.5;
    if (isTotal) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(leftMargin, currentY, contentWidth, rowH, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(15, 23, 42);
    } else {
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(51, 65, 85);
    }
    pdf.setFontSize(6.7);
    pdf.setDrawColor(226, 232, 240);
    pdf.rect(leftMargin, currentY, contentWidth, rowH, 'S');

    pdf.text(desc, colX61[0] + 2, currentY + 3.8);
    pdf.text(fmtInr(payable), colX61[1] + colW61[1] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtInr(paidItc), colX61[2] + colW61[2] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtInr(paidCash), colX61[3] + colW61[3] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtInr(cf), colX61[4] + colW61[4] - 2, currentY + 3.8, { align: 'right' });
    currentY += rowH;
  };

  render61Row('Integrated Tax (IGST)', overallDue.igst.tax_payable, overallDue.igst.paid_via_itc, overallDue.igst.tax_paid_in_cash, overallDue.igst.balance_credit_carried_forward);
  render61Row('Central Tax (CGST)', overallDue.cgst.tax_payable, overallDue.cgst.paid_via_itc, overallDue.cgst.tax_paid_in_cash, overallDue.cgst.balance_credit_carried_forward);
  render61Row('State / UT Tax (SGST)', overallDue.sgst.tax_payable, overallDue.sgst.paid_via_itc, overallDue.sgst.tax_paid_in_cash, overallDue.sgst.balance_credit_carried_forward);
  render61Row('Total Table 6.1 Net Settlement', overallDue.total.tax_payable, overallDue.total.paid_via_itc, overallDue.total.tax_paid_in_cash, overallDue.total.balance_credit_carried_forward, true);

  currentY += 5;

  // ==================== TRANSACTION SCHEDULES / REGISTERS ====================
  // Start new page for Detailed Schedules
  await addNewPage();

  drawTableHeader(
    'Schedule A: Outward Taxable Invoices Register (Intake / GSTR-1 Reconciled)',
    'Detailed invoice breakdown of supplies made during the period'
  );

  // Column headers for Outward Register
  // Widths: Date (18), Invoice No (24), Party (42), GSTIN (28), Supply (18), Taxable (24), Total Tax (26) = 180mm
  const colWReg = [18, 24, 42, 28, 18, 24, 26];
  const colXReg = [
    leftMargin,
    leftMargin + colWReg[0],
    leftMargin + colWReg[0] + colWReg[1],
    leftMargin + colWReg[0] + colWReg[1] + colWReg[2],
    leftMargin + colWReg[0] + colWReg[1] + colWReg[2] + colWReg[3],
    leftMargin + colWReg[0] + colWReg[1] + colWReg[2] + colWReg[3] + colWReg[4],
    leftMargin + colWReg[0] + colWReg[1] + colWReg[2] + colWReg[3] + colWReg[4] + colWReg[5]
  ];

  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 5.5, 'F');
  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Date', colXReg[0] + 1, currentY + 3.8);
  pdf.text('Invoice No.', colXReg[1] + 1, currentY + 3.8);
  pdf.text('Recipient / Customer', colXReg[2] + 1, currentY + 3.8);
  pdf.text('GSTIN', colXReg[3] + 1, currentY + 3.8);
  pdf.text('Type', colXReg[4] + 1, currentY + 3.8);
  pdf.text('Taxable (INR)', colXReg[5] + colWReg[5] - 1, currentY + 3.8, { align: 'right' });
  pdf.text('Tax (INR)', colXReg[6] + colWReg[6] - 1, currentY + 3.8, { align: 'right' });
  currentY += 5.5;

  const outwardList = intake.items.slice(0, 16);
  if (outwardList.length === 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(148, 163, 184);
    pdf.text('No outward taxable invoices recorded in this period.', leftMargin + 3, currentY + 4);
    currentY += 6;
  } else {
    outwardList.forEach((item) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.3);
      pdf.setTextColor(51, 65, 85);
      pdf.setDrawColor(241, 245, 249);
      pdf.rect(leftMargin, currentY, contentWidth, 4.8, 'S');

      pdf.text(formatDate(item.date), colXReg[0] + 1, currentY + 3.4);
      pdf.text(item.reference_number.substring(0, 15), colXReg[1] + 1, currentY + 3.4);
      pdf.text((item.party_name || 'Customer').substring(0, 26), colXReg[2] + 1, currentY + 3.4);
      pdf.text(item.party_gstin || 'Unregistered', colXReg[3] + 1, currentY + 3.4);
      pdf.text(item.supply_type === 'intra-state' ? 'Intra' : item.supply_type === 'inter-state' ? 'Inter' : 'Export', colXReg[4] + 1, currentY + 3.4);
      pdf.text(fmtInr(item.taxable_amount), colXReg[5] + colWReg[5] - 1, currentY + 3.4, { align: 'right' });
      pdf.text(fmtInr(item.total_tax), colXReg[6] + colWReg[6] - 1, currentY + 3.4, { align: 'right' });
      currentY += 4.8;
    });
  }

  currentY += 4;

  // Inward Supplies Register
  await checkPageBreak(35);

  drawTableHeader(
    'Schedule B: Inward Supplies / Eligible Purchase Vouchers Register (Outgoing / GSTR-2B)',
    'Detailed voucher breakdown of input tax credit claimed during the period'
  );

  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 5.5, 'F');
  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Date', colXReg[0] + 1, currentY + 3.8);
  pdf.text('Voucher No.', colXReg[1] + 1, currentY + 3.8);
  pdf.text('Supplier / Vendor', colXReg[2] + 1, currentY + 3.8);
  pdf.text('Category', colXReg[3] + 1, currentY + 3.8);
  pdf.text('Type', colXReg[4] + 1, currentY + 3.8);
  pdf.text('Taxable (INR)', colXReg[5] + colWReg[5] - 1, currentY + 3.8, { align: 'right' });
  pdf.text('ITC (INR)', colXReg[6] + colWReg[6] - 1, currentY + 3.8, { align: 'right' });
  currentY += 5.5;

  const inwardList = outgoing.items.slice(0, 16);
  if (inwardList.length === 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(148, 163, 184);
    pdf.text('No inward purchase vouchers recorded in this period.', leftMargin + 3, currentY + 4);
    currentY += 6;
  } else {
    inwardList.forEach((item) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.3);
      pdf.setTextColor(51, 65, 85);
      pdf.setDrawColor(241, 245, 249);
      pdf.rect(leftMargin, currentY, contentWidth, 4.8, 'S');

      pdf.text(formatDate(item.date), colXReg[0] + 1, currentY + 3.4);
      pdf.text(item.reference_number.substring(0, 15), colXReg[1] + 1, currentY + 3.4);
      pdf.text((item.party_name || 'Vendor').substring(0, 26), colXReg[2] + 1, currentY + 3.4);
      pdf.text((item.category || 'General').substring(0, 18), colXReg[3] + 1, currentY + 3.4);
      pdf.text(item.supply_type === 'intra-state' ? 'Intra' : 'Inter', colXReg[4] + 1, currentY + 3.4);
      pdf.text(fmtInr(item.taxable_amount), colXReg[5] + colWReg[5] - 1, currentY + 3.4, { align: 'right' });
      pdf.text(fmtInr(item.total_tax), colXReg[6] + colWReg[6] - 1, currentY + 3.4, { align: 'right' });
      currentY += 4.8;
    });
  }

  currentY += 5;

  // ==================== STATUTORY DECLARATION & SIGNATURE ====================
  await checkPageBreak(30);

  pdf.setFillColor(248, 250, 252);
  pdf.rect(leftMargin, currentY, contentWidth, 24, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(leftMargin, currentY, contentWidth, 24, 'S');

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text('STATUTORY VERIFICATION & DECLARATION', leftMargin + 3, currentY + 5);

  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  const declText =
    'I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my knowledge and belief and nothing has been concealed therefrom. Filed electronically under the provisions of the Central Goods and Services Tax Act, 2017 and respective State/UT Goods and Services Tax Acts.';
  const splitDecl = pdf.splitTextToSize(declText, contentWidth - 60);
  pdf.text(splitDecl, leftMargin + 3, currentY + 9.5);

  // Signature Block
  const sigX = rightTextX;
  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 41, 59);
  pdf.text(`For ${companySettings.company_name}`, sigX, currentY + 8, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Authorized Signatory / Tax Administrator', sigX, currentY + 12.5, { align: 'right' });
  pdf.text(`Date of Filing: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`, sigX, currentY + 16.5, { align: 'right' });
  pdf.text(`Place: ${companySettings.city || 'Gurugram'}, India`, sigX, currentY + 20.5, { align: 'right' });

  // Add Page Numbers (positioned safely above footer image if branding exists to prevent overlap)
  const totalPages = (pdf as any).internal.getNumberOfPages();
  const pageNumberY = footerStartY
    ? (footerStartY - 3)
    : (dimensions.pageHeight - 8);

  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(7.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(148, 163, 184);
    pdf.text(
      `Form GSTR-3B Statutory Return — Page ${i} of ${totalPages}`,
      dimensions.pageWidth / 2,
      pageNumberY,
      { align: 'center' }
    );
  }

  // Safe Filename
  const cleanPeriod = periodLabel.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `GSTR_3B_Return_${cleanPeriod}.pdf`;

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);

  const save = () => {
    pdf.save(filename);
  };

  return {
    pdf,
    blob,
    url,
    filename,
    save
  };
}
