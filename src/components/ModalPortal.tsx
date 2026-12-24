import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let activeLocks = 0;
let prevBodyOverflow = '';
let prevHtmlOverflow = '';

interface Props {
  children: ReactNode;
}

export default function ModalPortal({ children }: Props) {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (activeLocks === 0) {
      prevBodyOverflow = document.body.style.overflow;
      prevHtmlOverflow = document.documentElement.style.overflow;
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    }
    activeLocks += 1;

    return () => {
      activeLocks = Math.max(0, activeLocks - 1);
      if (activeLocks === 0) {
        document.body.style.overflow = prevBodyOverflow;
        document.documentElement.style.overflow = prevHtmlOverflow;
      }
    };
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
