import jsPDF from 'jspdf';
import { PDFBrandingUtils } from './pdfBrandingUtils';
import type { FinanceReportPDFOptions } from '../types/finance';

export interface FinanceReportPDFResult {
  pdf: jsPDF;
  blob: Blob;
  url: string;
  filename: string;
  save: () => void;
}

/**
 * Generates a compliant corporate Financial Report / Profit & Loss Statement PDF
 * formatted according to Irish Financial Law (Companies Act 2014 & FRS 102)
 * or Indian Financial Law (Schedule III, Companies Act 2013 & Ind AS).
 */
export async function generateFinanceReportPDF(
  options: FinanceReportPDFOptions
): Promise<FinanceReportPDFResult> {
  const {
    summary,
    health,
    incomeTransactions,
    expenseTransactions,
    companySettings,
    periodLabel,
    startDate,
    endDate
  } = options;

  // Determine Entity Jurisdiction
  const isIrish = options.isIrish ?? Boolean(
    companySettings.country?.code === 'IE' ||
    companySettings.country?.code === 'IRL' ||
    companySettings.country_id === 'IE' ||
    companySettings.country_id === 'IRL' ||
    companySettings.cro_number ||
    companySettings.vat_number
  );
  const currency = (options.currency || (isIrish ? 'EUR' : (companySettings.country?.currency_code || 'INR'))).toUpperCase();

  const pdf = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4'
  });
  pdf.setFont('helvetica');

  const dimensions = PDFBrandingUtils.getStandardDimensions();
  const leftMargin = dimensions.leftMargin; // 15mm
  const rightMargin = dimensions.rightMargin; // 195mm
  const pageWidth = dimensions.pageWidth; // 210mm
  const pageHeight = dimensions.pageHeight; // 297mm
  const contentWidth = rightMargin - leftMargin; // 180mm (Correct full printable width)
  const rightTextX = rightMargin - 5; // 190mm (Right-aligned text anchor)

  // Format currency values safely for standard PDF Helvetica font without encoding corruption
  const fmtPdfCurr = (amount: number, currCode: string = currency): string => {
    const code = (currCode || currency).toUpperCase();
    const isNeg = amount < 0;
    const abs = Math.abs(amount);

    if (code === 'INR') {
      const val = abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return isNeg ? `-INR ${val}` : `INR ${val}`;
    } else if (code === 'EUR') {
      const val = abs.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return isNeg ? `-EUR ${val}` : `EUR ${val}`;
    } else {
      const val = abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return isNeg ? `-${code} ${val}` : `${code} ${val}`;
    }
  };

  const formatDate = (dateStr: string): string => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString(isIrish ? 'en-IE' : 'en-IN', {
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
  let contentStartY = branding.contentStartY;
  let contentEndY = branding.contentEndY;
  let footerStartY = branding.footerStartY;

  let currentY = contentStartY + 4;

  const addNewPage = async () => {
    pdf.addPage();
    const result = await PDFBrandingUtils.applyBranding(pdf, companySettings, dimensions);
    contentStartY = result.contentStartY;
    contentEndY = result.contentEndY;
    footerStartY = result.footerStartY;
    return contentStartY + 6;
  };

  const checkPageBreak = async (requiredHeight: number) => {
    if (currentY + requiredHeight > contentEndY - 15) {
      currentY = await addNewPage();
    }
  };

  // ==================== DOCUMENT STATUTORY HEADER ====================
  // If company does not have a custom full-width header image, render standard corporate banner
  if (!companySettings.header_image_data) {
    pdf.setFillColor(30, 41, 59); // Slate-800
    pdf.rect(0, 0, pageWidth, 6, 'F');
    pdf.setFillColor(isIrish ? 16 : 37, isIrish ? 185 : 99, isIrish ? 129 : 235); // Accent line
    pdf.rect(0, 5, pageWidth, 1.5, 'F');
  }

  // Header Title & Jurisdiction Metadata (Left side)
  pdf.setTextColor(17, 24, 39);
  pdf.setFontSize(15);
  pdf.setFont('helvetica', 'bold');
  const mainTitle = isIrish ? 'PROFIT AND LOSS ACCOUNT' : 'STATEMENT OF PROFIT AND LOSS';
  pdf.text(mainTitle, leftMargin, currentY);
  currentY += 5;

  pdf.setFontSize(8.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(75, 85, 99);
  const legalStandard = isIrish
    ? 'Compliant with Companies Act 2014 & FRS 102 (Irish Financial Reporting Standard)'
    : 'Compliant with Schedule III of the Companies Act, 2013 & Indian Accounting Standards (Ind AS)';
  pdf.text(legalStandard, leftMargin, currentY);
  currentY += 5;

  // Metadata tags
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Period: ${periodLabel}`, leftMargin, currentY);
  pdf.text(`(${formatDate(startDate)} to ${formatDate(endDate)})`, leftMargin + 48, currentY);
  currentY += 4;
  pdf.text(`Jurisdiction: ${isIrish ? 'Republic of Ireland (Irish Financial Law)' : 'India (Indian Financial Law)'}`, leftMargin, currentY);
  pdf.text(`Currency: ${currency} (${isIrish ? 'EUR / €' : 'INR / ₹'})`, leftMargin + 85, currentY);

  // Company Details Block (Right side)
  let compY = currentY - 14;
  const compX = rightMargin;
  pdf.setFontSize(10.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(17, 24, 39);
  pdf.text(companySettings.company_name, compX, compY, { align: 'right' });
  compY += 4.5;

  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(75, 85, 99);

  if (isIrish) {
    if (companySettings.cro_number) {
      pdf.text(`CRO Company No: ${companySettings.cro_number}`, compX, compY, { align: 'right' });
      compY += 3.8;
    }
    if (companySettings.vat_number) {
      pdf.text(`VAT Registration: ${companySettings.vat_number}`, compX, compY, { align: 'right' });
      compY += 3.8;
    }
    if (companySettings.pan) {
      pdf.text(`Tax ID: ${companySettings.pan}`, compX, compY, { align: 'right' });
      compY += 3.8;
    }
    pdf.text('Registered in the Republic of Ireland', compX, compY, { align: 'right' });
    compY += 3.8;
  } else {
    if (companySettings.cin) {
      pdf.text(`CIN: ${companySettings.cin}`, compX, compY, { align: 'right' });
      compY += 3.8;
    }
    if (companySettings.gstin) {
      pdf.text(`GSTIN: ${companySettings.gstin}`, compX, compY, { align: 'right' });
      compY += 3.8;
    }
    if (companySettings.pan) {
      pdf.text(`PAN: ${companySettings.pan}`, compX, compY, { align: 'right' });
      compY += 3.8;
    }
    pdf.text('Registered in India', compX, compY, { align: 'right' });
    compY += 3.8;
  }

  // Address
  const addressParts = [
    companySettings.address_line1,
    companySettings.city,
    companySettings.state,
    companySettings.postal_code
  ].filter(Boolean);
  if (addressParts.length > 0) {
    const addrLine = addressParts.join(', ');
    const splitAddr = pdf.splitTextToSize(addrLine, 85);
    pdf.text(splitAddr[0] || '', compX, compY, { align: 'right' });
    compY += 4;
  }

  currentY = Math.max(currentY + 2, compY + 2);

  // Horizontal dividing rule
  pdf.setDrawColor(203, 213, 225); // Slate 300
  pdf.setLineWidth(0.4);
  pdf.line(leftMargin, currentY, rightMargin, currentY);
  currentY += 6;

  // ==================== HELPER DRAW FUNCTIONS ====================
  const drawSectionHeader = (title: string, subtitle?: string) => {
    pdf.setFillColor(30, 58, 138); // Deep Corporate Navy (#1E3A8A)
    const headerHeight = subtitle ? 11 : 7.5;
    pdf.rect(leftMargin, currentY, contentWidth, headerHeight, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'bold');
    pdf.text(title, leftMargin + 4, currentY + 5);
    if (subtitle) {
      pdf.setFontSize(7.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(226, 232, 240);
      pdf.text(subtitle, leftMargin + 4, currentY + 9);
    }
    pdf.setTextColor(0, 0, 0);
    currentY += headerHeight + 3.5;
  };

  const drawTableRow = (
    label: string,
    value: string,
    isTotal: boolean = false,
    isProfit: boolean = false,
    note?: string
  ) => {
    if (isTotal) {
      pdf.setFillColor(241, 245, 249); // Slate-100
      pdf.rect(leftMargin, currentY - 3, contentWidth, 6.5, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
    } else {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
    }

    if (isProfit) {
      const isNeg = value.includes('-') || value.includes('(');
      if (isNeg) {
        pdf.setTextColor(220, 38, 38); // Red
      } else {
        pdf.setTextColor(22, 163, 74); // Green
      }
    } else {
      pdf.setTextColor(17, 24, 39);
    }

    // Label
    pdf.text(label, leftMargin + 4, currentY);

    if (note) {
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(note, leftMargin + 70, currentY);
      if (!isTotal) {
        pdf.setFontSize(9);
        pdf.setTextColor(17, 24, 39);
      }
    }

    // Value ALIGNED RIGHT at rightTextX (190mm)
    pdf.text(value, rightTextX, currentY, { align: 'right' });

    currentY += 5.5;
  };

  // ==================== SECTION 1: INCOME / TURNOVER ====================
  await checkPageBreak(50);
  const incomeTitle = isIrish
    ? '1. TURNOVER & OPERATING INCOME'
    : 'I. REVENUE FROM OPERATIONS & OTHER INCOME';
  const incomeSubtitle = isIrish
    ? 'Revenue recognised from sales of services/goods and secondary operational receipts'
    : 'Gross revenue from primary operations and ancillary income per Schedule III';
  drawSectionHeader(incomeTitle, incomeSubtitle);

  if (summary.income.breakdown.length > 0) {
    summary.income.breakdown.forEach(({ label, amount }) => {
      drawTableRow(label, fmtPdfCurr(amount));
    });
  } else {
    drawTableRow('Revenue from Operations / Invoices', fmtPdfCurr(summary.income.invoices));
    if (summary.income.manualIncome > 0) {
      drawTableRow('Other Operating Income', fmtPdfCurr(summary.income.manualIncome));
    }
  }

  // Income subtotal
  pdf.setDrawColor(203, 213, 225);
  pdf.line(leftMargin, currentY - 2, rightMargin, currentY - 2);
  const incomeTotalLabel = isIrish ? 'Total Turnover & Operating Income (Net)' : 'Total Revenue (I) - Net of Tax';
  drawTableRow(incomeTotalLabel, fmtPdfCurr(summary.income.total), true);

  if (summary.income.tax && summary.income.tax > 0) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    drawTableRow(`Add: Statutory Tax Collected (${isIrish ? 'VAT' : 'GST'})`, fmtPdfCurr(summary.income.tax));
    drawTableRow(`Gross Operating Cash Inflow`, fmtPdfCurr(summary.income.gross || (summary.income.total + summary.income.tax)));
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(30, 41, 59);
  }
  currentY += 4;

  // ==================== SECTION 2: CAPITAL (IF PRESENT) ====================
  if (summary.capital.total > 0) {
    await checkPageBreak(40);
    const capTitle = isIrish
      ? '2. CAPITAL INJECTIONS & SHAREHOLDERS EQUITY'
      : 'CAPITAL RECEIPTS & SHARE CAPITAL';
    const capSubtitle = isIrish
      ? 'Equity reserve and capital investments recognised outside operational turnover'
      : 'Capital contributions and non-operational equity additions';
    drawSectionHeader(capTitle, capSubtitle);

    summary.capital.breakdown.forEach(({ label, amount }) => {
      drawTableRow(label, fmtPdfCurr(amount));
    });

    pdf.setDrawColor(203, 213, 225);
    pdf.line(leftMargin, currentY - 2, rightMargin, currentY - 2);
    const capTotalLabel = isIrish ? 'Total Capital Injections' : 'Total Capital Receipts';
    drawTableRow(capTotalLabel, fmtPdfCurr(summary.capital.total), true);
    currentY += 4;
  }

  // ==================== SECTION 3: EXPENSES ====================
  await checkPageBreak(50);
  const expenseTitle = isIrish
    ? '3. EXPENDITURE & OPERATING CHARGES'
    : 'II. EXPENSES & OPERATIONAL OUTFLOWS';
  const expenseSubtitle = isIrish
    ? 'Cost of sales, staff costs, administrative expenses and operating overheads'
    : 'Cost of services, employee benefit expenses, finance costs and general administrative expenses';
  drawSectionHeader(expenseTitle, expenseSubtitle);

  if (summary.expenses.breakdown.length > 0) {
    summary.expenses.breakdown.forEach(({ label, amount }) => {
      drawTableRow(label, fmtPdfCurr(amount));
    });
  } else {
    if (summary.expenses.operationalExpenses > 0) {
      drawTableRow('Operational Expenses', fmtPdfCurr(summary.expenses.operationalExpenses));
    }
    if (summary.expenses.salaries > 0) {
      drawTableRow('Staff Salaries & Wages', fmtPdfCurr(summary.expenses.salaries));
    }
    if (summary.expenses.bonuses > 0) {
      drawTableRow('Staff Bonuses & Incentives', fmtPdfCurr(summary.expenses.bonuses));
    }
    if (summary.expenses.manualExpenses > 0) {
      drawTableRow('Other Administrative Expenses', fmtPdfCurr(summary.expenses.manualExpenses));
    }
  }

  // Expense subtotal
  pdf.setDrawColor(203, 213, 225);
  pdf.line(leftMargin, currentY - 2, rightMargin, currentY - 2);
  const expenseTotalLabel = isIrish ? 'Total Operating Charges' : 'Total Expenses (II)';
  drawTableRow(expenseTotalLabel, fmtPdfCurr(summary.expenses.total), true);
  currentY += 5;

  // ==================== NET PROFIT / LOSS SUMMARY ROW ====================
  await checkPageBreak(25);
  // Double line top border
  pdf.setDrawColor(15, 23, 42); // Slate-900
  pdf.setLineWidth(0.4);
  pdf.line(leftMargin, currentY - 2, rightMargin, currentY - 2);
  pdf.line(leftMargin, currentY - 0.8, rightMargin, currentY - 0.8);

  const profitLabel = isIrish
    ? 'PROFIT / (LOSS) ON ORDINARY ACTIVITIES BEFORE TAXATION'
    : 'III. PROFIT / (LOSS) BEFORE TAX (I - II)';

  pdf.setFillColor(summary.netProfit >= 0 ? 240 : 254, summary.netProfit >= 0 ? 253 : 242, summary.netProfit >= 0 ? 244 : 242);
  pdf.rect(leftMargin, currentY + 0.5, contentWidth, 8, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(profitLabel, leftMargin + 4, currentY + 5.5);

  const profitColor = summary.netProfit >= 0 ? [22, 163, 74] : [220, 38, 38];
  pdf.setTextColor(profitColor[0], profitColor[1], profitColor[2]);
  pdf.text(fmtPdfCurr(summary.netProfit), rightTextX, currentY + 5.5, { align: 'right' });

  // Bottom double line
  currentY += 9;
  pdf.setDrawColor(15, 23, 42);
  pdf.line(leftMargin, currentY, rightMargin, currentY);
  pdf.line(leftMargin, currentY + 1.2, rightMargin, currentY + 1.2);
  currentY += 7;

  // ==================== KEY FINANCIAL METRICS / KPIS ====================
  await checkPageBreak(40);
  const metricsTitle = isIrish
    ? 'KEY PERFORMANCE INDICATORS (KPIs)'
    : 'KEY FINANCIAL RATIOS & STATUTORY METRICS';
  drawSectionHeader(metricsTitle);

  const opRatio = summary.income.total > 0
    ? ((summary.expenses.total / summary.income.total) * 100).toFixed(1)
    : '0.0';

  const metricsList = [
    { label: 'Gross Profit Margin', value: `${summary.profitMargin.toFixed(1)}%` },
    { label: isIrish ? 'Operating Cost Ratio' : 'Operating Expenses Ratio', value: `${opRatio}%` },
    { label: isIrish ? 'Year-to-Date Retained Profit' : 'YTD Profit', value: fmtPdfCurr(health?.yearToDateProfit || 0) },
    { label: isIrish ? 'Average Monthly Turnover' : 'Average Monthly Revenue', value: fmtPdfCurr(health?.averageMonthlyRevenue || 0) },
    { label: isIrish ? 'Average Monthly Operating Expense' : 'Average Monthly Expense', value: fmtPdfCurr(health?.averageMonthlyExpense || 0) },
    { label: 'Month-over-Month Growth', value: `${(health?.monthOverMonthGrowth || 0).toFixed(1)}%` }
  ];

  metricsList.forEach(m => {
    drawTableRow(m.label, m.value);
  });
  currentY += 5;

  // ==================== TRANSACTIONS SCHEDULE: INCOME ====================
  if (incomeTransactions.length > 0) {
    await checkPageBreak(45);
    const incScheduleTitle = isIrish
      ? 'TURNOVER & INCOME SCHEDULE'
      : 'REVENUE & INCOME TRANSACTIONS SCHEDULE';
    drawSectionHeader(incScheduleTitle);

    // Table Header
    const drawTxHeader = (amtLabel: string) => {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(leftMargin, currentY - 3, contentWidth, 6.5, 'F');
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(51, 65, 85);

      pdf.text('Date', leftMargin + 4, currentY + 1.5);
      pdf.text('Reference / No.', leftMargin + 28, currentY + 1.5);
      pdf.text('Category', leftMargin + 66, currentY + 1.5);
      pdf.text('Description / Party', leftMargin + 104, currentY + 1.5);
      pdf.text(amtLabel, rightTextX, currentY + 1.5, { align: 'right' });

      currentY += 6;
      pdf.setTextColor(17, 24, 39);
    };

    drawTxHeader(`Net Amount (${currency})`);

    pdf.setFont('helvetica', 'normal');
    let altRow = false;

    for (const txn of incomeTransactions) {
      if (currentY + 6 > contentEndY - 15) {
        currentY = await addNewPage();
        drawTxHeader(`Net Amount (${currency})`);
      }

      if (altRow) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(leftMargin, currentY - 3, contentWidth, 5.5, 'F');
      }

      pdf.setFontSize(7.5);
      pdf.text(formatDate(txn.transaction_date), leftMargin + 4, currentY + 1);
      pdf.text((txn.reference_number || '-').substring(0, 18), leftMargin + 28, currentY + 1);
      pdf.text((txn.category || txn.source_type || '-').substring(0, 18), leftMargin + 66, currentY + 1);

      const desc = (txn.description || txn.party_name || '-').substring(0, 38);
      pdf.text(desc, leftMargin + 104, currentY + 1);

      // Amount right-aligned
      pdf.text(fmtPdfCurr(txn.net_amount, txn.currency), rightTextX, currentY + 1, { align: 'right' });

      pdf.setDrawColor(241, 245, 249);
      pdf.line(leftMargin, currentY + 2.5, rightMargin, currentY + 2.5);

      currentY += 5;
      altRow = !altRow;
    }
    currentY += 4;
  }

  // ==================== TRANSACTIONS SCHEDULE: EXPENSES ====================
  if (expenseTransactions.length > 0) {
    await checkPageBreak(45);
    const expScheduleTitle = isIrish
      ? 'OPERATING EXPENDITURE SCHEDULE'
      : 'OPERATIONAL EXPENSE TRANSACTIONS SCHEDULE';
    drawSectionHeader(expScheduleTitle);

    const drawExpHeader = (amtLabel: string) => {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(leftMargin, currentY - 3, contentWidth, 6.5, 'F');
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(51, 65, 85);

      pdf.text('Date', leftMargin + 4, currentY + 1.5);
      pdf.text('Reference / Voucher', leftMargin + 28, currentY + 1.5);
      pdf.text('Category / Head', leftMargin + 66, currentY + 1.5);
      pdf.text('Description / Vendor', leftMargin + 104, currentY + 1.5);
      pdf.text(amtLabel, rightTextX, currentY + 1.5, { align: 'right' });

      currentY += 6;
      pdf.setTextColor(17, 24, 39);
    };

    drawExpHeader(`Net Amount (${currency})`);

    pdf.setFont('helvetica', 'normal');
    let altRow = false;

    for (const txn of expenseTransactions) {
      if (currentY + 6 > contentEndY - 15) {
        currentY = await addNewPage();
        drawExpHeader(`Net Amount (${currency})`);
      }

      if (altRow) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(leftMargin, currentY - 3, contentWidth, 5.5, 'F');
      }

      pdf.setFontSize(7.5);
      pdf.text(formatDate(txn.transaction_date), leftMargin + 4, currentY + 1);
      pdf.text((txn.reference_number || '-').substring(0, 18), leftMargin + 28, currentY + 1);
      pdf.text((txn.category || txn.source_type || '-').substring(0, 18), leftMargin + 66, currentY + 1);

      const desc = (txn.description || txn.party_name || '-').substring(0, 38);
      pdf.text(desc, leftMargin + 104, currentY + 1);

      // Amount right-aligned
      pdf.text(fmtPdfCurr(txn.net_amount, txn.currency), rightTextX, currentY + 1, { align: 'right' });

      pdf.setDrawColor(241, 245, 249);
      pdf.line(leftMargin, currentY + 2.5, rightMargin, currentY + 2.5);

      currentY += 5;
      altRow = !altRow;
    }
    currentY += 4;
  }

  // ==================== STATUTORY COMPLIANCE & LEGAL NOTE ====================
  await checkPageBreak(30);
  currentY += 4;
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.4);
  pdf.line(leftMargin, currentY, rightMargin, currentY);
  currentY += 4.5;

  pdf.setFontSize(7.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(71, 85, 105);

  if (isIrish) {
    pdf.text('STATUTORY COMPLIANCE & JURISDICTION (COMPANIES ACT 2014 & FRS 102 - IRELAND)', leftMargin, currentY);
    currentY += 3.8;
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(100, 116, 139);
    const statutoryNote = `This management profit and loss statement has been prepared in accordance with the provisions of Part 6 of the Companies Act 2014 and Financial Reporting Standard 102 (FRS 102). CRO Registration Number: ${companySettings.cro_number || 'N/A'}, VAT Registration Number: ${companySettings.vat_number || 'N/A'}. Registered Office in the Republic of Ireland.`;
    const splitNote = pdf.splitTextToSize(statutoryNote, contentWidth);
    pdf.text(splitNote, leftMargin, currentY);
    currentY += splitNote.length * 3.2 + 2;

    pdf.text(`This is a computer-generated statutory report issued by ${companySettings.company_name} and does not require a physical signature under the Companies Act 2014.`, leftMargin, currentY);
  } else {
    pdf.text('STATUTORY COMPLIANCE & JURISDICTION (COMPANIES ACT, 2013 & Ind AS - INDIA)', leftMargin, currentY);
    currentY += 3.8;
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(100, 116, 139);
    const statutoryNote = `This Statement of Profit and Loss has been prepared in accordance with Schedule III of the Companies Act, 2013 and applicable Indian Accounting Standards (Ind AS). Corporate Identity Number (CIN): ${companySettings.cin || 'N/A'}, GSTIN: ${companySettings.gstin || 'N/A'}, PAN: ${companySettings.pan || 'N/A'}. Registered Office in India.`;
    const splitNote = pdf.splitTextToSize(statutoryNote, contentWidth);
    pdf.text(splitNote, leftMargin, currentY);
    currentY += splitNote.length * 3.2 + 2;

    pdf.text(`This is a computer-generated statutory financial statement issued by ${companySettings.company_name} and does not require a physical signature under the Companies Act, 2013.`, leftMargin, currentY);
  }

  // Generation timestamp and internal ID
  currentY += 3.5;
  pdf.setFontSize(7);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`Generated: ${new Date().toLocaleString(isIrish ? 'en-IE' : 'en-IN')}`, leftMargin, currentY);
  pdf.text(`Doc Ref: KDADKS-FIN-${isIrish ? 'IRL' : 'IND'}-${new Date().getTime().toString().slice(-8)}`, rightMargin, currentY, { align: 'right' });

  // ==================== RUNNING PAGE NUMBERS ====================
  const totalPages = pdf.getNumberOfPages();
  const pageNumberY = footerStartY
    ? (footerStartY - 3)
    : (pageHeight - 8);

  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(7.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(148, 163, 184);
    pdf.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageNumberY, { align: 'center' });
  }

  // Generate output blob and download action
  const entityTag = isIrish ? 'IRL' : 'IND';
  const cleanPeriod = periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Financial_Report_${entityTag}_${cleanPeriod}.pdf`;

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);

  const save = () => {
    pdf.save(filename);
  };

  if (options.action === 'download') {
    save();
  }

  return {
    pdf,
    blob,
    url,
    filename,
    save
  };
}
