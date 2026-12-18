declare module 'paynow' {
  export class CartItem {
    title: string;
    amount: number;
    quantity: number;
    constructor(title: string, amount: number, quantity?: number);
  }

  export class Cart {
    items: CartItem[];
    length(): number;
    add(item: CartItem): number;
    getTotal(): number;
    summary(): string;
  }

  export class Payment {
    reference: string;
    authEmail?: string;
    items: Cart;
    constructor(reference: string, authEmail?: string, items?: Cart);
    add(title: string, amount: number, quantity?: number): this;
    info(): string;
    total(): number;
  }

  export interface InnBucksInfo {
    authorizationcode: string;
    deep_link_url: string;
    qr_code: string;
    expires_at?: string;
  }

  export class InitResponse {
    status: string;
    success: boolean;
    hasRedirect: boolean;
    isInnbucks: boolean;
    error?: string;
    pollUrl?: string;
    redirectUrl?: string;
    instructions?: string;
    innbucks_info?: InnBucksInfo[];
  }

  export class StatusResponse {
    error?: string;
    reference?: string;
    amount?: string;
    paynowReference?: string;
    pollUrl?: string;
    status?: string;
  }

  export class Paynow {
    integrationId: string;
    integrationKey: string;
    resultUrl: string;
    returnUrl: string;
    constructor(
      integrationId?: string,
      integrationKey?: string,
      resultUrl?: string,
      returnUrl?: string
    );
    createPayment(reference: string, authEmail?: string): Payment;
    send(payment: Payment): Promise<InitResponse | undefined>;
    sendMobile(
      payment: Payment,
      phone: string,
      method: string
    ): Promise<InitResponse | undefined>;
    pollTransaction(url: string): Promise<InitResponse | undefined>;
    parseStatusUpdate(response: string): StatusResponse;
    verifyHash(values: Record<string, string>): boolean;
    generateHash(values: Record<string, string>, integrationKey: string): string;
  }
}
