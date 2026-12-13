import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type WiredBaseProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  elevation?: number;
  fill?: string;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'wired-card': WiredBaseProps;
      'wired-divider': WiredBaseProps;
      'wired-button': WiredBaseProps & { disabled?: boolean };
    }
  }
}
