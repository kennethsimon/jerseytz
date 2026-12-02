'use client';

import { toast } from 'sonner';

type Feedback = {
  id: string;
  description?: string;
  action?: { label: string; onClick: () => void };
};

export const feedback = {
  success: (title: string, options: Feedback) => toast.success(title, options),
  error: (title: string, options: Feedback) => toast.error(title, { duration: 6500, ...options }),
  warning: (title: string, options: Feedback) => toast.warning(title, options),
  info: (title: string, options: Feedback) => toast.info(title, options),
  loading: (title: string, options: Feedback) => toast.loading(title, options),
  dismiss: (id: string) => toast.dismiss(id),
};
