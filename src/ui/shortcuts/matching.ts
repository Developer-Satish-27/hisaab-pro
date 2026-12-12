export interface ParsedCombo {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

export function parseCombo(combo: string): ParsedCombo {
  const tokens = combo
    .split('+')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  let ctrl = false;
  let alt = false;
  let shift = false;
  let key = '';

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'meta') {
      ctrl = true;
    } else if (lower === 'alt' || lower === 'option') {
      alt = true;
    } else if (lower === 'shift') {
      shift = true;
    } else {
      key = normalizeKeyName(token);
    }
  }

  return { ctrl, alt, shift, key };
}

function normalizeKeyName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === 'esc') return 'escape';
  if (lower === 'return') return 'enter';
  if (lower === 'spacebar' || lower === ' ') return ' ';
  return lower;
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function isPrintableSingleKey(parsed: ParsedCombo): boolean {
  return !parsed.ctrl && !parsed.alt && parsed.key.length === 1;
}

export function matchesKeyboardEvent(event: KeyboardEvent, combo: string): boolean {
  const parsed = parseCombo(combo);
  const eventKey = normalizeKeyName(event.key);
  const hasCtrlOrMeta = event.ctrlKey || event.metaKey;

  if (parsed.ctrl !== hasCtrlOrMeta) return false;
  if (parsed.alt !== event.altKey) return false;

  // '?' is normally typed with Shift+/ on standard keyboards; support both '?' and Shift+'/'
  if (parsed.key === '?') {
    return eventKey === '?' || (event.shiftKey && eventKey === '/');
  }

  if (parsed.shift !== event.shiftKey) return false;

  return parsed.key === eventKey;
}

export function formatComboLabel(combo: string): string {
  return combo
    .split('+')
    .map((part) => {
      const trimmed = part.trim();
      return trimmed.toLowerCase() === 'escape' ? 'Esc' : trimmed;
    })
    .join('+');
}
