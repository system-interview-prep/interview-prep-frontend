import api from "@lib/apiClient";

export type SystemFeedbackContext = "matching" | "interview" | "practice_progress" | "general";
export type SystemFeedbackStatus = "open" | "reviewing" | "resolved";

export type AdminSystemFeedback = {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  context_type: SystemFeedbackContext;
  context_id: string | null;
  context_title: string | null;
  context_url: string | null;
  rating: "helpful" | "not_helpful" | null;
  category: string | null;
  comment: string | null;
  context_snapshot: Record<string, string>;
  status: SystemFeedbackStatus;
  created_at: string;
  updated_at: string;
};

export const systemFeedbackAdminApi = {
  list: (limit: number, offset: number) =>
    api.get<{ items: AdminSystemFeedback[]; total: number; limit: number; offset: number }>(
      "/admin/feedback",
      { params: { limit, offset } },
    ),
  updateStatus: (id: string, status: SystemFeedbackStatus) =>
    api.patch<{ feedback: AdminSystemFeedback }>(
      `/admin/feedback/${encodeURIComponent(id)}`,
      { status },
    ),
};
