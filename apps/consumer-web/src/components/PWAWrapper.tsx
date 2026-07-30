import { ReactNode } from 'react';

interface PWAWrapperProps {
  children: ReactNode;
  maxWidth?: string;
}

export function PWAWrapper({ children, maxWidth = '428px' }: PWAWrapperProps) {
  return (
    <div className="min-h-[100dvh] bg-[#F8F9FA]">
      <div className="mx-auto" style={{ maxWidth }}>
        {children}
      </div>
    </div>
  );
}
