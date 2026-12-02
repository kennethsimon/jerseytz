'use client';

import { CheckCircle2, CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { Toaster } from 'sonner';

export function AdminFeedback() {
  return (
    <Toaster
      className="admin-toast"
      position="bottom-right"
      duration={4000}
      offset={24}
      mobileOffset={{ left: 16, right: 16, bottom: 'max(24px, env(safe-area-inset-bottom))' }}
      visibleToasts={1}
      closeButton
      icons={{
        success: <CheckCircle2 size={18} />,
        error: <CircleAlert size={18} />,
        warning: <TriangleAlert size={18} />,
        info: <Info size={18} />,
      }}
    />
  );
}
