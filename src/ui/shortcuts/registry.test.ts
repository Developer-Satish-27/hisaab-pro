import { describe, expect, it } from 'vitest';
import { ShortcutRegistry } from './registry';

function createKeyEvent(
  key: string,
  opts: { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; target?: EventTarget } = {}
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey: opts.ctrlKey ?? false,
    altKey: opts.altKey ?? false,
    shiftKey: opts.shiftKey ?? false,
    bubbles: true,
    cancelable: true,
  });
  if (opts.target) {
    Object.defineProperty(event, 'target', { value: opts.target });
  }
  return event;
}

describe('ShortcutRegistry', () => {
  it('matches Tally-style default voucher and action keys', () => {
    const registry = new ShortcutRegistry();

    expect(registry.findMatch(createKeyEvent('F4'))?.actionId).toBe('voucher.contra');
    expect(registry.findMatch(createKeyEvent('F5'))?.actionId).toBe('voucher.payment');
    expect(registry.findMatch(createKeyEvent('F6'))?.actionId).toBe('voucher.receipt');
    expect(registry.findMatch(createKeyEvent('F7'))?.actionId).toBe('voucher.journal');
    expect(registry.findMatch(createKeyEvent('F8'))?.actionId).toBe('voucher.sales');
    expect(registry.findMatch(createKeyEvent('F9'))?.actionId).toBe('voucher.purchase');
    expect(registry.findMatch(createKeyEvent('F8', { ctrlKey: true }))?.actionId).toBe(
      'voucher.creditNote'
    );
    expect(registry.findMatch(createKeyEvent('F9', { ctrlKey: true }))?.actionId).toBe(
      'voucher.debitNote'
    );
    expect(registry.findMatch(createKeyEvent('c', { altKey: true }))?.actionId).toBe(
      'action.create'
    );
    expect(registry.findMatch(createKeyEvent('g', { altKey: true }))?.actionId).toBe('nav.goTo');
    expect(registry.findMatch(createKeyEvent('Escape'))?.actionId).toBe('nav.back');
    expect(registry.findMatch(createKeyEvent('d', { altKey: true }))?.actionId).toBe(
      'action.delete'
    );
    expect(registry.findMatch(createKeyEvent('x', { altKey: true }))?.actionId).toBe(
      'action.cancel'
    );
    expect(registry.findMatch(createKeyEvent('a', { ctrlKey: true }))?.actionId).toBe(
      'action.accept'
    );
    expect(registry.findMatch(createKeyEvent('Enter', { ctrlKey: true }))?.actionId).toBe(
      'action.accept'
    );
    expect(registry.findMatch(createKeyEvent('/', { ctrlKey: true }))?.actionId).toBe(
      'general.help'
    );
    expect(registry.findMatch(createKeyEvent('?', { shiftKey: true }))?.actionId).toBe(
      'general.help'
    );
  });

  it('supports alternate safe bindings', () => {
    const registry = new ShortcutRegistry();
    const match = registry.findMatch(createKeyEvent('5', { altKey: true }));
    expect(match?.actionId).toBe('voucher.payment');
    expect(match?.usedAlternate).toBe(true);
  });

  it('skips printable ? and Ctrl+A inside input elements while keeping F-keys and Ctrl+Enter', () => {
    const registry = new ShortcutRegistry();
    const input = document.createElement('input');

    expect(registry.findMatch(createKeyEvent('?', { shiftKey: true, target: input }))).toBeNull();
    expect(registry.findMatch(createKeyEvent('a', { ctrlKey: true, target: input }))).toBeNull();
    expect(
      registry.findMatch(createKeyEvent('Enter', { ctrlKey: true, target: input }))?.actionId
    ).toBe('action.accept');
    expect(registry.findMatch(createKeyEvent('F5', { target: input }))?.actionId).toBe(
      'voucher.payment'
    );
  });

  it('persists custom bindings and supports resetting back to defaults', () => {
    const registry = new ShortcutRegistry();
    registry.setCustomBindings('voucher.sales', ['Alt+S']);

    expect(registry.getBindings('voucher.sales')).toEqual(['Alt+S']);
    expect(registry.findMatch(createKeyEvent('s', { altKey: true }))?.actionId).toBe(
      'voucher.sales'
    );

    // Reloading a fresh registry instance reads persisted overrides
    const reloaded = new ShortcutRegistry();
    expect(reloaded.getBindings('voucher.sales')).toEqual(['Alt+S']);

    reloaded.resetBindings('voucher.sales');
    expect(reloaded.getBindings('voucher.sales')).toEqual(['F8']);
  });
});
