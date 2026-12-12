import {
  getStoredShortcutOverrides,
  setStoredShortcutOverrides,
  type ShortcutOverridesMap,
} from '../../data/preferences';
import { DEFAULT_SHORTCUTS } from './defaults';
import {
  isEditableElement,
  isPrintableSingleKey,
  matchesKeyboardEvent,
  parseCombo,
} from './matching';
import type { ResolvedShortcut, ShortcutActionId, ShortcutDefinition } from './types';

export interface ShortcutMatch {
  readonly actionId: ShortcutActionId;
  readonly combo: string;
  readonly usedAlternate: boolean;
}

/**
 * Central shortcut registry.
 * Default bindings ko user-customizable overrides ke saath merge karta hai.
 */
export class ShortcutRegistry {
  private readonly definitions: readonly ShortcutDefinition[];
  private overrides: ShortcutOverridesMap;

  constructor(
    definitions: readonly ShortcutDefinition[] = DEFAULT_SHORTCUTS,
    initialOverrides?: ShortcutOverridesMap
  ) {
    this.definitions = definitions;
    this.overrides = initialOverrides ?? getStoredShortcutOverrides();
  }

  getAll(): readonly ResolvedShortcut[] {
    return this.definitions.map((def) => {
      const override = this.overrides[def.id];
      const hasOverride = Array.isArray(override) && override.length > 0;
      return {
        ...def,
        bindings: hasOverride ? override : def.defaultBindings,
        isCustomized: hasOverride,
      };
    });
  }

  getBindings(actionId: ShortcutActionId): readonly string[] {
    const found = this.getAll().find((item) => item.id === actionId);
    return found ? found.bindings : [];
  }

  setCustomBindings(actionId: ShortcutActionId, combos: readonly string[]): void {
    const cleaned = combos.map((c) => c.trim()).filter((c) => c.length > 0);
    if (cleaned.length === 0) {
      this.overrides = Object.fromEntries(
        Object.entries(this.overrides).filter(([key]) => key !== actionId)
      );
    } else {
      this.overrides = { ...this.overrides, [actionId]: cleaned };
    }
    setStoredShortcutOverrides(this.overrides);
  }

  resetBindings(actionId?: ShortcutActionId): void {
    if (!actionId) {
      this.overrides = {};
    } else {
      this.overrides = Object.fromEntries(
        Object.entries(this.overrides).filter(([key]) => key !== actionId)
      );
    }
    setStoredShortcutOverrides(this.overrides);
  }

  findMatch(event: KeyboardEvent): ShortcutMatch | null {
    const editable = isEditableElement(event.target);

    for (const item of this.getAll()) {
      for (const combo of item.bindings) {
        if (!this.canFireCombo(item, combo, editable)) continue;
        if (matchesKeyboardEvent(event, combo)) {
          return { actionId: item.id, combo, usedAlternate: false };
        }
      }

      if (item.alternateBindings) {
        for (const combo of item.alternateBindings) {
          if (!this.canFireCombo(item, combo, editable)) continue;
          if (matchesKeyboardEvent(event, combo)) {
            return { actionId: item.id, combo, usedAlternate: true };
          }
        }
      }
    }

    return null;
  }

  private canFireCombo(def: ResolvedShortcut, combo: string, isEditableTarget: boolean): boolean {
    if (!isEditableTarget) return true;

    const parsed = parseCombo(combo);
    // Input ke andar printable single keys (e.g. '?') kabhi intercept nahi karni
    if (isPrintableSingleKey(parsed)) return false;

    // Input ke andar Ctrl+A ko native Select All ke liye chhod dein
    if (parsed.ctrl && !parsed.alt && !parsed.shift && parsed.key === 'a') {
      return false;
    }

    return Boolean(def.allowInInput);
  }
}
