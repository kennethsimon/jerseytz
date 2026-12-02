'use client';

import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { Toaster } from 'sonner';

export function FeedbackProvider() {
  return (
    <Toaster
      className="storefront-feedback"
      position="bottom-right"
      visibleToasts={1}
      duration={4000}
      offset={24}
      mobileOffset={{ left: 16, right: 16, bottom: 'max(88px, env(safe-area-inset-bottom))' }}
      closeButton
      icons={{
        success: <CircleCheck size={18} />,
        error: <CircleAlert size={18} />,
        warning: <TriangleAlert size={18} />,
        info: <Info size={18} />,
      }}
    />
  );
}
