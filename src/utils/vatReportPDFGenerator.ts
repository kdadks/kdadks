import jsPDF from 'jspdf';
import { PDFBrandingUtils } from './pdfBrandingUtils';
import type { VATReportPDFOptions } from '../types/finance';

export interface VATReportPDFResult {
  pdf: jsPDF;
  blob: Blob;
  url: string;
  filename: string;
  save: () => void;
}

/**
 * Generates an official statutory Form VAT 3 Return Summary PDF
 * formatted according to Irish Financial Law (Value-Added Tax Consolidation Act 2010).
 */
export async function generateVATReportPDF(
  options: VATReportPDFOptions
): Promise<VATReportPDFResult> {
  const { report, companySettings } = options;
  const { intake, outgoing, overallDue, statisticalBoxes, periodLabel, calendarYear, statutoryDueDate, rosDueDate } = report;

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

  const fmtEur = (amount: number): string => {
    const isNeg = amount < 0;
    const abs = Math.abs(amount);
    const val = abs.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return isNeg ? `-EUR ${val}` : `EUR ${val}`;
  };

  const formatDate = (dateStr: string): string => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-IE', {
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
  pdf.text('REVENUE IRELAND — FORM VAT 3', leftMargin + 4, currentY + 6.5);

  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139); // Slate-500
  pdf.text('Statutory Value-Added Tax Return under Value-Added Tax Consolidation Act 2010', leftMargin + 4, currentY + 11.5);
  pdf.text('Office of the Revenue Commissioners | Dublin, Republic of Ireland', leftMargin + 4, currentY + 16.5);
  pdf.text(`Return Period: ${periodLabel} | Tax Year: ${calendarYear}`, leftMargin + 4, currentY + 20.5);

  // Right-side statutory metadata
  const metaX = rightTextX;
  pdf.setFontSize(8.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 41, 59);
  pdf.text(`VAT Reg No: ${companySettings.vat_number || 'UNREGISTERED'}`, metaX, currentY + 6.5, { align: 'right' });

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`CRO Company No: ${companySettings.cro_number || 'N/A'}`, metaX, currentY + 11, { align: 'right' });
  pdf.text(`Filing Basis: Invoice Accounting Basis`, metaX, currentY + 15.5, { align: 'right' });
  pdf.text(`Due: ${statutoryDueDate} (ROS: ${rosDueDate})`, metaX, currentY + 20, { align: 'right' });

  currentY += 27;

  // ==================== 3 KEY METRICS CARDS (INTAKE, OUTGOING, DUE) ====================
  const cardWidth = (contentWidth - 6) / 3; // 58mm each
  const cardHeight = 22;

  // 1. VAT Intake (Box T1 - VAT on Sales)
  pdf.setFillColor(239, 246, 255); // Blue-50
  pdf.rect(leftMargin, currentY, cardWidth, cardHeight, 'F');
  pdf.setDrawColor(191, 219, 254);
  pdf.rect(leftMargin, currentY, cardWidth, cardHeight, 'S');

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(29, 78, 216);
  pdf.text('1. VAT INTAKE (BOX T1 - SALES)', leftMargin + 3, currentY + 5);

  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(fmtEur(intake.boxT1), leftMargin + 3, currentY + 11.5);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Gross Turnover: ${fmtEur(intake.grossTurnover)}`, leftMargin + 3, currentY + 16.5);
  pdf.text(`Net Turnover: ${fmtEur(intake.netTurnover)}`, leftMargin + 3, currentY + 20);

  // 2. VAT Outgoing (Box T2 - VAT on Purchases)
  const card2X = leftMargin + cardWidth + 3;
  pdf.setFillColor(240, 253, 244); // Green-50
  pdf.rect(card2X, currentY, cardWidth, cardHeight, 'F');
  pdf.setDrawColor(187, 247, 208);
  pdf.rect(card2X, currentY, cardWidth, cardHeight, 'S');

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(21, 128, 61);
  pdf.text('2. VAT OUTGOING (BOX T2 - PURCHASES)', card2X + 3, currentY + 5);

  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(fmtEur(outgoing.boxT2), card2X + 3, currentY + 11.5);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Gross Purchases: ${fmtEur(outgoing.grossPurchases)}`, card2X + 3, currentY + 16.5);
  pdf.text(`Deductible Inputs: ${fmtEur(outgoing.netPurchases)}`, card2X + 3, currentY + 20);

  // 3. Overall Due (Box T3 / Box T4)
  const card3X = card2X + cardWidth + 3;
  const isPayable = overallDue.status === 'payable';
  if (isPayable) {
    pdf.setFillColor(254, 242, 242);
    pdf.setDrawColor(254, 202, 202);
  } else {
    pdf.setFillColor(240, 249, 255);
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
  pdf.text(isPayable ? '3. OVERALL DUE (BOX T3 PAYABLE)' : '3. OVERALL (BOX T4 REPAYABLE)', card3X + 3, currentY + 5);

  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  if (isPayable) {
    pdf.setTextColor(185, 28, 28);
  } else {
    pdf.setTextColor(3, 105, 161);
  }
  pdf.text(fmtEur(isPayable ? overallDue.boxT3NetPayable : overallDue.boxT4NetRepayable), card3X + 3, currentY + 11.5);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  pdf.text(isPayable ? `ROS Payment Due: ${rosDueDate}` : 'Repayment Claimable from Revenue', card3X + 3, currentY + 16.5);
  pdf.text(`Status: ${isPayable ? 'Net Tax Payable (T1 > T2)' : 'Net Tax Repayable (T2 > T1)'}`, card3X + 3, currentY + 20);

  currentY += cardHeight + 5;

  // ==================== STATUTORY VAT 3 BOXES TABLE ====================
  const drawTableHeader = (title: string, subtitle?: string) => {
    pdf.setFillColor(30, 58, 138); // Navy #1E3A8A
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

  drawTableHeader(
    'Revenue Commissioners Ireland — Form VAT 3 Official Statutory Boxes',
    'Submitted pursuant to the provisions of Section 76 of the Value-Added Tax Consolidation Act 2010'
  );

  // Column definitions for VAT 3 Boxes: 4 columns
  // Box Code (25mm), Description (90mm), Basis / Condition (35mm), Amount (30mm) = 180mm
  const colWVat = [25, 90, 35, 30];
  const colXVat = [
    leftMargin,
    leftMargin + colWVat[0],
    leftMargin + colWVat[0] + colWVat[1],
    leftMargin + colWVat[0] + colWVat[1] + colWVat[2]
  ];

  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'S');

  pdf.setFontSize(6.8);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Box Code', colXVat[0] + 2, currentY + 4.2);
  pdf.text('Official Statutory Description', colXVat[1] + 2, currentY + 4.2);
  pdf.text('Statutory Condition', colXVat[2] + 2, currentY + 4.2);
  pdf.text('Amount (EUR)', colXVat[3] + colWVat[3] - 2, currentY + 4.2, { align: 'right' });
  currentY += 6;

  const renderBoxRow = (code: string, desc: string, condition: string, amt: number, highlight: boolean = false) => {
    const rowH = 5.5;
    if (highlight) {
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

    pdf.text(code, colXVat[0] + 2, currentY + 3.8);
    pdf.text(desc, colXVat[1] + 2, currentY + 3.8);
    pdf.text(condition, colXVat[2] + 2, currentY + 3.8);
    pdf.text(fmtEur(amt), colXVat[3] + colWVat[3] - 2, currentY + 3.8, { align: 'right' });
    currentY += rowH;
  };

  renderBoxRow('Box T1', 'VAT on Sales (Output VAT liability on goods & services)', 'Turnover supplies', intake.boxT1);
  renderBoxRow('Box T2', 'VAT on Purchases (Allowable deductible business inputs under s.59)', 'Deductible inputs', outgoing.boxT2);
  renderBoxRow('Box T3', 'Net VAT Payable to Revenue (Payment due to Revenue Commissioners)', 'If Box T1 > Box T2', overallDue.boxT3NetPayable, overallDue.status === 'payable');
  renderBoxRow('Box T4', 'Net VAT Repayable by Revenue (Refund claimable from Revenue)', 'If Box T2 > Box T1', overallDue.boxT4NetRepayable, overallDue.status === 'repayable');
  renderBoxRow('Box E1', 'Intra-EU Supplies of Goods (Dispatches to registered traders)', 'Statistical return', statisticalBoxes.boxE1);
  renderBoxRow('Box E2', 'Intra-EU Acquisitions of Goods (Arrivals from EU member states)', 'Statistical return', statisticalBoxes.boxE2);
  renderBoxRow('Box ES1', 'Intra-EU Qualifying Services Supplied (VIES declaration total)', 's.56 & VIES', statisticalBoxes.boxES1);
  renderBoxRow('Box ES2', 'Intra-EU Qualifying Services Received (Reverse Charge applies)', 's.56 Reverse charge', statisticalBoxes.boxES2);

  currentY += 4;

  // ==================== STATUTORY VAT RATE SCHEDULE ====================
  drawTableHeader(
    'Schedule of VAT Rates & Turnover Analysis',
    'Analysis of taxable supplies by Irish statutory rate band (Standard, Reduced, Second Reduced, Zero, Exempt)'
  );

  // Column definitions for Rates Schedule: 5 columns
  // Rate Band (48mm), Rate % (22mm), Net Turnover (38mm), VAT Amount (36mm), Gross Amount (36mm) = 180mm
  const colWRate = [48, 22, 38, 36, 36];
  const colXRate = [
    leftMargin,
    leftMargin + colWRate[0],
    leftMargin + colWRate[0] + colWRate[1],
    leftMargin + colWRate[0] + colWRate[1] + colWRate[2],
    leftMargin + colWRate[0] + colWRate[1] + colWRate[2] + colWRate[3]
  ];

  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(leftMargin, currentY, contentWidth, 6, 'S');

  pdf.setFontSize(6.8);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Rate Band Description', colXRate[0] + 2, currentY + 4.2);
  pdf.text('Statutory Rate', colXRate[1] + 2, currentY + 4.2);
  pdf.text('Net Turnover (EUR)', colXRate[2] + colWRate[2] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('VAT Amount (EUR)', colXRate[3] + colWRate[3] - 2, currentY + 4.2, { align: 'right' });
  pdf.text('Gross Amount (EUR)', colXRate[4] + colWRate[4] - 2, currentY + 4.2, { align: 'right' });
  currentY += 6;

  const renderRateRow = (label: string, rate: string, net: number, vat: number, gross: number, isTotal: boolean = false) => {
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

    pdf.text(label, colXRate[0] + 2, currentY + 3.8);
    pdf.text(rate, colXRate[1] + 2, currentY + 3.8);
    pdf.text(fmtEur(net), colXRate[2] + colWRate[2] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtEur(vat), colXRate[3] + colWRate[3] - 2, currentY + 3.8, { align: 'right' });
    pdf.text(fmtEur(gross), colXRate[4] + colWRate[4] - 2, currentY + 3.8, { align: 'right' });
    currentY += rowH;
  };

  const rs = intake.rateSchedule;
  renderRateRow('Standard Rate Supplies', '23.0%', rs.standard23.netTurnover, rs.standard23.vatAmount, rs.standard23.grossAmount);
  renderRateRow('Reduced Rate Supplies', '13.5%', rs.reduced135.netTurnover, rs.reduced135.vatAmount, rs.reduced135.grossAmount);
  renderRateRow('Second Reduced Rate', '9.0%', rs.secondReduced9.netTurnover, rs.secondReduced9.vatAmount, rs.secondReduced9.grossAmount);
  renderRateRow('Zero Rated (Intra-EU / Exports)', '0.0%', rs.zeroRated.netTurnover, rs.zeroRated.vatAmount, rs.zeroRated.grossAmount);
  renderRateRow('Exempt Turnover', 'Exempt', rs.exempt.netTurnover, rs.exempt.vatAmount, rs.exempt.grossAmount);
  renderRateRow('Total Statutory Turnover & Box T1 VAT', 'All Bands', intake.netTurnover, intake.boxT1, intake.grossTurnover, true);

  currentY += 5;

  // ==================== DETAILED SCHEDULES ====================
  await addNewPage();

  drawTableHeader(
    'Schedule 1: Outward VAT Sales Invoices Audit Trail',
    'Itemized list of customer invoices issued in the taxable period'
  );

  // Column definitions for Outward Sales Schedule: 7 columns
  // Widths: Date (18), Invoice No (24), Client (42), VAT No (28), Type (18), Net (24), VAT (26) = 180mm
  const colWSales = [18, 24, 42, 28, 18, 24, 26];
  const colXSales = [
    leftMargin,
    leftMargin + colWSales[0],
    leftMargin + colWSales[0] + colWSales[1],
    leftMargin + colWSales[0] + colWSales[1] + colWSales[2],
    leftMargin + colWSales[0] + colWSales[1] + colWSales[2] + colWSales[3],
    leftMargin + colWSales[0] + colWSales[1] + colWSales[2] + colWSales[3] + colWSales[4],
    leftMargin + colWSales[0] + colWSales[1] + colWSales[2] + colWSales[3] + colWSales[4] + colWSales[5]
  ];

  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 5.5, 'F');
  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Date', colXSales[0] + 1, currentY + 3.8);
  pdf.text('Invoice No.', colXSales[1] + 1, currentY + 3.8);
  pdf.text('Client / Customer', colXSales[2] + 1, currentY + 3.8);
  pdf.text('VAT Reg No.', colXSales[3] + 1, currentY + 3.8);
  pdf.text('Territory', colXSales[4] + 1, currentY + 3.8);
  pdf.text('Net (EUR)', colXSales[5] + colWSales[5] - 1, currentY + 3.8, { align: 'right' });
  pdf.text('VAT (EUR)', colXSales[6] + colWSales[6] - 1, currentY + 3.8, { align: 'right' });
  currentY += 5.5;

  const salesList = intake.items.slice(0, 16);
  if (salesList.length === 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(148, 163, 184);
    pdf.text('No outward sales invoices recorded in this period.', leftMargin + 3, currentY + 4);
    currentY += 6;
  } else {
    salesList.forEach((item) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.3);
      pdf.setTextColor(51, 65, 85);
      pdf.setDrawColor(241, 245, 249);
      pdf.rect(leftMargin, currentY, contentWidth, 4.8, 'S');

      pdf.text(formatDate(item.date), colXSales[0] + 1, currentY + 3.4);
      pdf.text(item.reference_number.substring(0, 15), colXSales[1] + 1, currentY + 3.4);
      pdf.text((item.customer_name || 'Client').substring(0, 26), colXSales[2] + 1, currentY + 3.4);
      pdf.text(item.vat_number || 'Unregistered', colXSales[3] + 1, currentY + 3.4);
      pdf.text(item.destination_type === 'domestic' ? 'IE' : item.destination_type === 'intra-eu' ? 'EU' : 'Non-EU', colXSales[4] + 1, currentY + 3.4);
      pdf.text(fmtEur(item.net_amount), colXSales[5] + colWSales[5] - 1, currentY + 3.4, { align: 'right' });
      pdf.text(fmtEur(item.vat_amount), colXSales[6] + colWSales[6] - 1, currentY + 3.4, { align: 'right' });
      currentY += 4.8;
    });
  }

  currentY += 4;

  // Inward Deductible VAT Purchases Schedule
  await checkPageBreak(35);

  drawTableHeader(
    'Schedule 2: Inward Deductible VAT Purchases Audit Trail (Box T2 Inputs)',
    'Itemized list of allowable deductible business expenses incurred under s.59 VATCA 2010'
  );

  pdf.setFillColor(241, 245, 249);
  pdf.rect(leftMargin, currentY, contentWidth, 5.5, 'F');
  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(51, 65, 85);
  pdf.text('Date', colXSales[0] + 1, currentY + 3.8);
  pdf.text('Expense No.', colXSales[1] + 1, currentY + 3.8);
  pdf.text('Vendor / Supplier', colXSales[2] + 1, currentY + 3.8);
  pdf.text('Expense Category', colXSales[3] + 1, currentY + 3.8);
  pdf.text('Territory', colXSales[4] + 1, currentY + 3.8);
  pdf.text('Net (EUR)', colXSales[5] + colWSales[5] - 1, currentY + 3.8, { align: 'right' });
  pdf.text('VAT (EUR)', colXSales[6] + colWSales[6] - 1, currentY + 3.8, { align: 'right' });
  currentY += 5.5;

  const purchasesList = outgoing.items.slice(0, 16);
  if (purchasesList.length === 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(148, 163, 184);
    pdf.text('No inward deductible purchases recorded in this period.', leftMargin + 3, currentY + 4);
    currentY += 6;
  } else {
    purchasesList.forEach((item) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.3);
      pdf.setTextColor(51, 65, 85);
      pdf.setDrawColor(241, 245, 249);
      pdf.rect(leftMargin, currentY, contentWidth, 4.8, 'S');

      pdf.text(formatDate(item.date), colXSales[0] + 1, currentY + 3.4);
      pdf.text(item.reference_number.substring(0, 15), colXSales[1] + 1, currentY + 3.4);
      pdf.text((item.vendor_name || 'Vendor').substring(0, 26), colXSales[2] + 1, currentY + 3.4);
      pdf.text((item.category || 'General').substring(0, 18), colXSales[3] + 1, currentY + 3.4);
      pdf.text('IE', colXSales[4] + 1, currentY + 3.4);
      pdf.text(fmtEur(item.net_amount), colXSales[5] + colWSales[5] - 1, currentY + 3.4, { align: 'right' });
      pdf.text(fmtEur(item.vat_amount), colXSales[6] + colWSales[6] - 1, currentY + 3.4, { align: 'right' });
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
  pdf.text('STATUTORY DECLARATION & REVENUE SIGN-OFF', leftMargin + 3, currentY + 5);

  pdf.setFontSize(6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  const declText =
    'I declare that the particulars given in this return are true and correct. Submitted in accordance with the provisions of the Value-Added Tax Consolidation Act 2010. Retain all source tax invoices and accounting records for a minimum statutory period of six years pursuant to Section 84 of the Act.';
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
  pdf.text('Authorized Director / Tax Agent', sigX, currentY + 12.5, { align: 'right' });
  pdf.text(`Date of Filing: ${new Date().toLocaleDateString('en-IE', { day: '2-digit', month: 'short', year: 'numeric' })}`, sigX, currentY + 16.5, { align: 'right' });
  pdf.text(`Place: Dublin, Ireland`, sigX, currentY + 20.5, { align: 'right' });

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
      `Revenue Ireland Form VAT 3 Statutory Return — Page ${i} of ${totalPages}`,
      dimensions.pageWidth / 2,
      pageNumberY,
      { align: 'center' }
    );
  }

  // Safe Filename
  const cleanPeriod = periodLabel.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `Revenue_Ireland_VAT3_Return_${cleanPeriod}.pdf`;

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
