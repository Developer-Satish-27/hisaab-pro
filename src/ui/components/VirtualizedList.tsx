import { useState, type ReactNode } from 'react';

interface VirtualizedListProps<T> {
  items: readonly T[];
  itemHeight: number;
  maxHeight: number;
  overscan?: number;
  getKey: (item: T) => string;
  renderRow: (item: T, index: number) => ReactNode;
  ariaLabel?: string;
}

/**
 * Lightweight fixed-height list virtualizer: renders sirf visible slice + overscan rows,
 * taaki 100+ ledgers hone par bhi DOM halka aur scroll smooth rahe.
 */
export function VirtualizedList<T>({
  items,
  itemHeight,
  maxHeight,
  overscan = 4,
  getKey,
  renderRow,
  ariaLabel,
}: VirtualizedListProps<T>) {
  const [scrollTop, setScrollTop] = useState(0);

  const totalHeight = items.length * itemHeight;
  const visibleCount = Math.ceil(maxHeight / itemHeight);
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const endIndex = Math.min(items.length, startIndex + visibleCount + overscan * 2);

  const visibleItems = items.slice(startIndex, endIndex);
  const offsetY = startIndex * itemHeight;

  return (
    <div
      className="virtual-scroll-container"
      style={{ maxHeight, overflowY: 'auto', position: 'relative' }}
      onScroll={(e) => {
        setScrollTop(e.currentTarget.scrollTop);
      }}
      role="region"
      aria-label={ariaLabel}
      data-testid="virtualized-list"
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            transform: `translateY(${String(offsetY)}px)`,
          }}
        >
          {visibleItems.map((item, idx) => (
            <div key={getKey(item)} style={{ height: itemHeight }}>
              {renderRow(item, startIndex + idx)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
