import { jsPDF } from 'jspdf';
import type {
  ConfirmedOrder,
  CustomerOrderRecord,
  OrderPrivateShippingInfo,
  SalesInvoiceRecord,
  StoreCommerceConfig,
} from '../types/store';

export interface InvoiceLineItem {
  title: string;
  size: string;
  color?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface InvoiceCustomerDetails {
  fullName?: string;
  email?: string;
  phone?: string;
  clubOrTeam?: string;
  address?: string;
  apartment?: string;
  city?: string;
  postalCode?: string;
  country?: string;
}

export interface InvoiceData {
  invoiceNumber: string;
  orderNumber: string;
  orderRef: string;
  orderDate: string;
  status: string;
  estimatedDelivery: string;
  paymentMethod: string;
  shippingMethod: string;
  dispatchCourier?: string;
  trackingNumber?: string;
  storeName: string;
  currency: string;
  taxRatePercent?: number;
  discountCode?: string;
  discountPercentage?: number;
  subtotal: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  total: number;
  customer: InvoiceCustomerDetails;
  items: InvoiceLineItem[];
}

function formatPaymentMethod(method: string, paynowMode?: string): string {
  switch (method) {
    case 'paynow':
      return paynowMode
        ? `Paynow Zimbabwe (${paynowMode.toUpperCase()})`
        : 'Paynow Zimbabwe (Web / EcoCash / OneMoney)';
    case 'apple_pay':
      return 'Apple Pay';
    case 'offside_vault':
      return 'Offside Vault';
    default:
      return 'Credit / Debit Card';
  }
}

function formatShippingMethod(method: string): string {
  return method === 'express'
    ? 'Express Priority Courier'
    : 'Standard Delivery Courier';
}

function formatCurrency(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  return `${symbol}${safe.toFixed(2)}`;
}

function toInvoiceNumber(orderNumber: string): string {
  const clean = orderNumber.replace(/^OF-/i, '').replace(/[^A-Z0-9-]/gi, '').toUpperCase();
  return `INV-${clean || 'ORDER'}`;
}

function toSafeFilename(orderNumber: string): string {
  const clean = orderNumber.replace(/[^A-Za-z0-9_-]/g, '');
  return `Offside-Invoice-${clean || 'order'}.pdf`;
}

export function buildInvoiceFromConfirmedOrder(
  order: ConfirmedOrder,
  commerceConfig?: StoreCommerceConfig
): InvoiceData {
  const c = order.customer;
  return {
    invoiceNumber: toInvoiceNumber(order.orderNumber),
    orderNumber: order.orderNumber,
    orderRef: order.orderRef,
    orderDate: order.date,
    status: order.status,
    estimatedDelivery: order.estimatedDelivery,
    paymentMethod: formatPaymentMethod(c.paymentMethod, c.paynowMode),
    shippingMethod: formatShippingMethod(c.shippingMethod),
    dispatchCourier: order.dispatchCourier,
    trackingNumber: order.trackingNumber,
    storeName: commerceConfig?.storeName || 'Offside Apparell',
    currency: commerceConfig?.currency || 'USD',
    taxRatePercent: commerceConfig?.taxRatePercent,
    discountCode: c.discountCode || undefined,
    discountPercentage: c.discountPercentage || undefined,
    subtotal: Number(order.subtotal || 0),
    discountAmount: Number(order.discountAmount || 0),
    shippingAmount: Number(order.shippingAmount || 0),
    taxAmount: Number(order.taxAmount || 0),
    total: Number(order.total || 0),
    customer: {
      fullName: `${c.firstName || ''} ${c.lastName || ''}`.trim() || undefined,
      email: c.email || undefined,
      phone: c.phone || undefined,
      clubOrTeam: c.clubOrTeam || undefined,
      address: c.address || undefined,
      apartment: c.apartment || undefined,
      city: c.city || undefined,
      postalCode: c.postalCode || undefined,
      country: c.country || undefined,
    },
    items: order.items.map((it) => ({
      title: it.title,
      size: it.size,
      color: it.color,
      quantity: Math.max(1, Number(it.quantity || 1)),
      unitPrice: Number(it.price || 0),
      lineTotal: Number(it.price || 0) * Math.max(1, Number(it.quantity || 1)),
    })),
  };
}

export function buildInvoiceFromOrderRecord(
  order: CustomerOrderRecord,
  shipping?: OrderPrivateShippingInfo | null,
  commerceConfig?: StoreCommerceConfig
): InvoiceData {
  return {
    invoiceNumber: toInvoiceNumber(order.orderNumber),
    orderNumber: order.orderNumber,
    orderRef: order.orderRef,
    orderDate: order.date,
    status: order.status,
    estimatedDelivery: order.estimatedDelivery,
    paymentMethod: formatPaymentMethod(order.paymentMethod),
    shippingMethod: formatShippingMethod(order.shippingMethod),
    dispatchCourier: order.dispatchCourier,
    trackingNumber: order.trackingNumber,
    storeName: commerceConfig?.storeName || 'Offside Apparell',
    currency: commerceConfig?.currency || 'USD',
    taxRatePercent: commerceConfig?.taxRatePercent,
    discountCode: order.discountCode || undefined,
    discountPercentage: order.discountPercentage || undefined,
    subtotal: Number(order.subtotal || 0),
    discountAmount: Number(order.discountAmount || 0),
    shippingAmount: Number(order.shippingAmount || 0),
    taxAmount: Number(order.taxAmount || 0),
    total: Number(order.total || 0),
    customer: shipping
      ? {
          fullName: `${shipping.firstName || ''} ${shipping.lastName || ''}`.trim() || undefined,
          email: shipping.email || undefined,
          phone: shipping.phone || undefined,
          clubOrTeam: shipping.clubOrTeam || undefined,
          address: shipping.address || undefined,
          apartment: shipping.apartment || undefined,
          city: shipping.city || undefined,
          postalCode: shipping.postalCode || undefined,
          country: shipping.country || undefined,
        }
      : {},
    items: order.items.map((it) => ({
      title: it.title,
      size: it.size,
      color: it.color,
      quantity: Math.max(1, Number(it.quantity || 1)),
      unitPrice: Number(it.price || 0),
      lineTotal: Number(it.price || 0) * Math.max(1, Number(it.quantity || 1)),
    })),
  };
}

export function buildInvoiceFromPersistedInvoice(
  invoice: SalesInvoiceRecord,
  shipping?: OrderPrivateShippingInfo | null
): InvoiceData {
  return {
    invoiceNumber: invoice.invoiceNumber,
    orderNumber: invoice.orderNumber,
    orderRef: invoice.orderRef,
    orderDate: invoice.issueDate,
    status: invoice.orderStatus,
    estimatedDelivery: invoice.estimatedDelivery,
    paymentMethod: formatPaymentMethod(invoice.paymentMethod),
    shippingMethod: formatShippingMethod(invoice.shippingMethod),
    dispatchCourier: invoice.dispatchCourier,
    trackingNumber: invoice.trackingNumber,
    storeName: invoice.storeName || 'Offside Apparell',
    currency: invoice.currency || 'USD',
    taxRatePercent: invoice.taxRatePercent,
    discountCode: invoice.discountCode || undefined,
    discountPercentage: invoice.discountPercentage || undefined,
    subtotal: Number(invoice.subtotal || 0),
    discountAmount: Number(invoice.discountAmount || 0),
    shippingAmount: Number(invoice.shippingAmount || 0),
    taxAmount: Number(invoice.taxAmount || 0),
    total: Number(invoice.total || 0),
    customer: shipping
      ? {
          fullName:
            `${shipping.firstName || ''} ${shipping.lastName || ''}`.trim() ||
            invoice.customerName ||
            undefined,
          email: shipping.email || undefined,
          phone: shipping.phone || undefined,
          clubOrTeam: shipping.clubOrTeam || undefined,
          address: shipping.address || undefined,
          apartment: shipping.apartment || undefined,
          city: shipping.city || undefined,
          postalCode: shipping.postalCode || undefined,
          country: shipping.country || undefined,
        }
      : {
          fullName: invoice.customerName || undefined,
          city: invoice.destination || undefined,
        },
    items: invoice.items.map((it) => ({
      title: it.title,
      size: it.size,
      color: it.color,
      quantity: Math.max(1, Number(it.quantity || 1)),
      unitPrice: Number(it.unitPrice || 0),
      lineTotal: Number(it.lineTotal ?? Number(it.unitPrice || 0) * Math.max(1, Number(it.quantity || 1))),
    })),
  };
}

async function loadLogoDataUrl(): Promise<string | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Logo load failed'));
      img.src = '/assets/aistudio/Logo_c65ddf9c.png';
    });
    const canvas = document.createElement('canvas');
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 128) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 128) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function downloadSalesOrderInvoicePdf(data: InvoiceData): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const NAVY: [number, number, number] = [11, 27, 59];
  const CRIMSON: [number, number, number] = [214, 35, 40];
  const SLATE_DARK: [number, number, number] = [30, 41, 59];
  const SLATE_MID: [number, number, number] = [100, 116, 139];
  const SLATE_LIGHT: [number, number, number] = [246, 248, 252];
  const BORDER: [number, number, number] = [226, 232, 240];
  const EMERALD_BG: [number, number, number] = [236, 253, 245];
  const EMERALD_TXT: [number, number, number] = [4, 120, 87];

  const logoDataUrl = await loadLogoDataUrl();

  // Header band
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 40, 'F');
  doc.setFillColor(...CRIMSON);
  doc.rect(0, 40, pageWidth, 2.2, 'F');

  let brandTextX = margin;
  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, 9, 22, 22, 3, 3, 'F');
    doc.addImage(logoDataUrl, 'PNG', margin + 2, 11, 18, 18);
    brandTextX = margin + 27;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(data.storeName.toUpperCase(), brandTextX, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Performance Athletic Apparel  ·  Harare, Zimbabwe', brandTextX, 24);
  doc.text('store.offsideapparell.com  ·  orders@offsideapparell.co.zw', brandTextX, 29);

  // Right header: Sales Invoice title & invoice meta
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('SALES INVOICE', pageWidth - margin, 17, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`Invoice #: ${data.invoiceNumber}`, pageWidth - margin, 23.5, { align: 'right' });
  doc.text(`Order #: #${data.orderNumber}`, pageWidth - margin, 28.5, { align: 'right' });
  doc.text(`Date: ${data.orderDate}`, pageWidth - margin, 33.5, { align: 'right' });

  // Paid badge bar below header
  let y = 51;
  doc.setFillColor(...EMERALD_BG);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(margin, y - 4.8, 30, 7.5, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...EMERALD_TXT);
  doc.text('PAID IN FULL', margin + 15, y, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_MID);
  doc.text(`ORDER STATUS: ${data.status.toUpperCase()}`, margin + 35, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Ref: ${data.orderRef}`, pageWidth - margin, y, { align: 'right' });

  // Two-column info cards: Bill To / Ship To  |  Order & Fulfillment
  y += 9;
  const colGap = 6;
  const colWidth = (contentWidth - colGap) / 2;

  const billLines: string[] = [];
  if (data.customer.fullName) billLines.push(data.customer.fullName);
  if (data.customer.clubOrTeam) billLines.push(data.customer.clubOrTeam);
  if (data.customer.address) {
    billLines.push(
      data.customer.apartment
        ? `${data.customer.address}, ${data.customer.apartment}`
        : data.customer.address
    );
  }
  const cityLine = [
    data.customer.city,
    data.customer.postalCode,
    data.customer.country,
  ]
    .filter(Boolean)
    .join(', ');
  if (cityLine) billLines.push(cityLine);
  if (data.customer.email) billLines.push(data.customer.email);
  if (data.customer.phone) billLines.push(data.customer.phone);
  if (billLines.length === 0) {
    billLines.push('Customer shipping details stored privately.');
    billLines.push(`Order Reference: ${data.orderRef}`);
  }

  const metaRows: Array<[string, string]> = [
    ['Payment Method', data.paymentMethod],
    ['Shipping Method', data.shippingMethod],
    ['Est. Delivery', data.estimatedDelivery],
  ];
  if (data.dispatchCourier) metaRows.push(['Courier', data.dispatchCourier]);
  if (data.trackingNumber) metaRows.push(['Tracking #', data.trackingNumber]);

  const cardHeight = Math.max(30, 12 + Math.max(billLines.length, metaRows.length) * 5.1);

  // Left Card
  doc.setFillColor(...SLATE_LIGHT);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, colWidth, cardHeight, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...CRIMSON);
  doc.text('BILL TO / SHIP TO', margin + 5, y + 6.5);
  doc.setDrawColor(...BORDER);
  doc.line(margin + 5, y + 8.8, margin + colWidth - 5, y + 8.8);

  let ly = y + 14;
  billLines.forEach((line, idx) => {
    const wrapped = doc.splitTextToSize(line, colWidth - 10) as string[];
    doc.setFont('helvetica', idx === 0 && data.customer.fullName ? 'bold' : 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...(idx === 0 && data.customer.fullName ? NAVY : SLATE_DARK));
    wrapped.forEach((part) => {
      if (ly < y + cardHeight - 2) {
        doc.text(part, margin + 5, ly);
        ly += 4.7;
      }
    });
  });

  // Right Card
  const rightX = margin + colWidth + colGap;
  doc.setFillColor(...SLATE_LIGHT);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(rightX, y, colWidth, cardHeight, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...CRIMSON);
  doc.text('ORDER & FULFILLMENT', rightX + 5, y + 6.5);
  doc.setDrawColor(...BORDER);
  doc.line(rightX + 5, y + 8.8, rightX + colWidth - 5, y + 8.8);

  let ry = y + 14;
  for (const [label, value] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MID);
    doc.text(`${label}:`, rightX + 5, ry);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_DARK);
    const valLines = doc.splitTextToSize(value, colWidth - 36) as string[];
    doc.text(valLines[0] || value, rightX + colWidth - 5, ry, { align: 'right' });
    ry += 5;
  }

  // Line Items Table
  y += cardHeight + 9;
  const colItemX = margin + 4;
  const colVariantX = margin + 96;
  const colQtyX = margin + 132;
  const colUnitX = margin + 154;
  const colTotalX = pageWidth - margin - 4;

  const drawTableHeader = (headerY: number) => {
    doc.setFillColor(...NAVY);
    doc.roundedRect(margin, headerY, contentWidth, 9, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('ITEM DESCRIPTION', colItemX, headerY + 5.8);
    doc.text('SIZE / COLOR', colVariantX, headerY + 5.8);
    doc.text('QTY', colQtyX, headerY + 5.8, { align: 'right' });
    doc.text('UNIT PRICE', colUnitX, headerY + 5.8, { align: 'right' });
    doc.text('LINE TOTAL', colTotalX, headerY + 5.8, { align: 'right' });
    return headerY + 10.5;
  };

  y = drawTableHeader(y);

  data.items.forEach((item, index) => {
    const titleLines = doc.splitTextToSize(item.title, 86) as string[];
    const variantStr = item.color ? `${item.size} · ${item.color}` : item.size;
    const variantLines = doc.splitTextToSize(variantStr, 28) as string[];
    const rowLines = Math.max(titleLines.length, variantLines.length, 1);
    const rowHeight = Math.max(9.5, rowLines * 4.5 + 4);

    if (y + rowHeight > pageHeight - 55) {
      doc.addPage();
      y = drawTableHeader(18);
    }

    if (index % 2 === 1) {
      doc.setFillColor(...SLATE_LIGHT);
      doc.rect(margin, y - 1, contentWidth, rowHeight, 'F');
    }

    doc.setDrawColor(...BORDER);
    doc.line(margin, y + rowHeight - 1, pageWidth - margin, y + rowHeight - 1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text(titleLines, colItemX, y + 4.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MID);
    doc.text(variantLines, colVariantX, y + 4.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_DARK);
    doc.text(String(item.quantity), colQtyX, y + 4.3, { align: 'right' });
    doc.text(formatCurrency(item.unitPrice, data.currency), colUnitX, y + 4.3, {
      align: 'right',
    });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(formatCurrency(item.lineTotal, data.currency), colTotalX, y + 4.3, {
      align: 'right',
    });

    y += rowHeight;
  });

  // Totals Summary Box
  y += 7;
  if (y > pageHeight - 55) {
    doc.addPage();
    y = 22;
  }

  const totalsWidth = 78;
  const totalsX = pageWidth - margin - totalsWidth;

  const summaryRows: Array<{ label: string; value: string; accent?: boolean }> = [
    { label: 'Subtotal', value: formatCurrency(data.subtotal, data.currency) },
  ];
  if (data.discountAmount > 0) {
    const label = data.discountCode
      ? `Discount (${data.discountCode}${data.discountPercentage ? ` · ${data.discountPercentage}%` : ''})`
      : 'Discount';
    summaryRows.push({
      label,
      value: `-${formatCurrency(data.discountAmount, data.currency)}`,
      accent: true,
    });
  }
  summaryRows.push({
    label: 'Courier Delivery',
    value:
      data.shippingAmount === 0
        ? 'FREE'
        : formatCurrency(data.shippingAmount, data.currency),
  });
  summaryRows.push({
    label: data.taxRatePercent !== undefined ? `Tax (${data.taxRatePercent}%)` : 'Tax',
    value: formatCurrency(data.taxAmount, data.currency),
  });

  const boxHeight = summaryRows.length * 6.5 + 15;
  doc.setFillColor(...SLATE_LIGHT);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(totalsX, y, totalsWidth, boxHeight, 2.5, 2.5, 'FD');

  let ty = y + 6.5;
  for (const row of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_MID);
    doc.text(row.label, totalsX + 5, ty);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...(row.accent ? EMERALD_TXT : SLATE_DARK));
    doc.text(row.value, totalsX + totalsWidth - 5, ty, { align: 'right' });
    ty += 6.5;
  }

  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.5);
  doc.line(totalsX + 5, ty - 2, totalsX + totalsWidth - 5, ty - 2);
  doc.setLineWidth(0.2);

  ty += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  doc.text('TOTAL PAID', totalsX + 5, ty);
  doc.setTextColor(...CRIMSON);
  doc.text(`${formatCurrency(data.total, data.currency)} ${data.currency}`, totalsX + totalsWidth - 5, ty, {
    align: 'right',
  });

  // Left-side thank you & policy note beside totals box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Thank you for shopping with us.', margin, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_MID);
  const noteText =
    `Use order number #${data.orderNumber} to track live shipment updates on the storefront. ` +
    'For sizing exchanges, team kits, or billing inquiries, reply with this invoice number.';
  const noteLines = doc.splitTextToSize(noteText, contentWidth - totalsWidth - 8) as string[];
  doc.text(noteLines, margin, y + 13);

  // Page footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER);
    doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_MID);
    doc.text(
      `${data.storeName}  ·  Official Computer-Generated Sales Invoice  ·  Invoice ${data.invoiceNumber}`,
      margin,
      pageHeight - 11
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 11, {
      align: 'right',
    });
  }

  doc.save(toSafeFilename(data.orderNumber));
}
