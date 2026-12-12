export type ShortcutCategory = 'vouchers' | 'navigation' | 'actions' | 'general';

export type ShortcutActionId =
  | 'voucher.contra'
  | 'voucher.payment'
  | 'voucher.receipt'
  | 'voucher.journal'
  | 'voucher.sales'
  | 'voucher.purchase'
  | 'voucher.creditNote'
  | 'voucher.debitNote'
  | 'voucher.stockJournal'
  | 'action.create'
  | 'nav.goTo'
  | 'nav.back'
  | 'action.delete'
  | 'action.cancel'
  | 'action.accept'
  | 'general.help';

export interface ShortcutDefinition {
  readonly id: ShortcutActionId;
  readonly category: ShortcutCategory;
  readonly labelKey: string;
  readonly defaultBindings: readonly string[];
  readonly alternateBindings?: readonly string[];
  /**
   * Editable fields (input/textarea/select) ke andar ye shortcut chale ya nahi.
   * Agar true ho to bhi printable single-char combos (jaise '?') inputs me skip hote hain.
   */
  readonly allowInInput?: boolean;
  readonly browserConflictNote?: string;
}

export interface ResolvedShortcut extends ShortcutDefinition {
  readonly bindings: readonly string[];
  readonly isCustomized: boolean;
}

export type ShortcutHandler = () => void;
