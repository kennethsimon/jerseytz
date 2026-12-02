'use client';

import { toast } from 'sonner';

type FeedbackOptions = {
  id: string;
  description?: string;
  action?: { label: string; onClick: () => void };
};

export const adminFeedback = {
  success: (title: string, options: FeedbackOptions) => toast.success(title, options),
  error: (title: string, options: FeedbackOptions) =>
    toast.error(title, { duration: 6500, ...options }),
  warning: (title: string, options: FeedbackOptions) => toast.warning(title, options),
  info: (title: string, options: FeedbackOptions) => toast.info(title, options),
  loading: (title: string, options: FeedbackOptions) => toast.loading(title, options),
  dismiss: (id: string) => toast.dismiss(id),
};
