'use client';
import { useEffect } from 'react';
import { motion, stagger, useAnimate } from 'motion/react';
import { cn } from '@/lib/utils';

export const TextGenerateEffect = ({
  words,
  className,
  filter = true,
  duration = 0.5,
}: {
  words: string;
  className?: string;
  filter?: boolean;
  duration?: number;
}) => {
  const [scope, animate] = useAnimate();
  const wordsArray = words.split(' ');
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      void animate('span', { opacity: 1, filter: 'none' }, { duration: 0 });
      return;
    }
    void animate(
      'span',
      {
        opacity: 1,
        filter: filter ? 'blur(0px)' : 'none',
      },
      {
        duration: duration ? duration : 1,
        delay: stagger(0.15),
      }
    );
  }, [animate, duration, filter, words]);

  const renderWords = () => {
    return (
      <motion.span ref={scope} className="inline">
        {wordsArray.map((word, idx) => {
          return (
            <motion.span
              key={`${word}-${String(idx)}`}
              className="opacity-0 motion-reduce:opacity-100"
              style={{
                filter: filter ? 'blur(8px)' : 'none',
              }}
            >
              {word}
              {idx < wordsArray.length - 1 ? ' ' : ''}
            </motion.span>
          );
        })}
      </motion.span>
    );
  };

  return (
    <span className={cn('inline-block font-bold leading-snug tracking-tight', className)}>
      {renderWords()}
    </span>
  );
};
