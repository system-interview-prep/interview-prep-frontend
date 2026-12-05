import { redirect } from "next/navigation";

/** Admins read the bank only; importing questions is the interview expert's job (expert portal). */
export default function AdminQuestionImportPage() {
  redirect("/admin/question-bank");
}
